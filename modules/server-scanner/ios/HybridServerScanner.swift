import Foundation
import NitroModules

/// Finds Jellyfin servers without multicast, which iOS reserves for apps with a special entitlement.
/// Every address on the local network is asked directly, two ways: Jellyfin's discovery question on
/// UDP 7359, and its public info page on port 8096 for servers (often in Docker) that don't expose it.
final class HybridServerScanner: HybridServerScannerSpec {
  func scan(onFound: @escaping (DiscoveredServer) -> Void) throws -> Promise<Void> {
    return Promise.async {
      let found = FoundServers(onFound: onFound)
      let hosts = LocalNetwork.hosts()
      await withTaskGroup(of: Void.self) { group in
        group.addTask { await Self.askByDiscovery(hosts, found) }
        group.addTask { await Self.askByWeb(hosts, found) }
      }
    }
  }

  private static func askByWeb(_ hosts: [String], _ found: FoundServers) async {
    let session = makeSession(timeout: 1.5)
    defer { session.finishTasksAndInvalidate() }
    await withTaskGroup(of: Void.self) { group in
      for (index, host) in hosts.enumerated() {
        if index >= 64 { await group.next() }
        group.addTask { await check("http://\(host):8096", session, found) }
      }
    }
  }

  private static func askByDiscovery(_ hosts: [String], _ found: FoundServers) async {
    let session = makeSession(timeout: 4)
    defer { session.finishTasksAndInvalidate() }
    // The advertised address can be unreachable from here, so only report the ones that answer.
    await withTaskGroup(of: Void.self) { group in
      for await address in Discovery.replies(from: hosts) {
        group.addTask { await check(address, session, found) }
      }
    }
  }

  private static func makeSession(timeout: TimeInterval) -> URLSession {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = timeout
    configuration.timeoutIntervalForResource = timeout
    return URLSession(configuration: configuration)
  }

  private struct PublicInfo: Decodable {
    let Id: String
    let ServerName: String
    let Version: String
    let ProductName: String?
  }

  private static func check(_ address: String, _ session: URLSession, _ found: FoundServers) async {
    guard let url = URL(string: address + "/System/Info/Public"),
      let (data, response) = try? await session.data(from: url),
      (response as? HTTPURLResponse)?.statusCode == 200,
      let info = try? JSONDecoder().decode(PublicInfo.self, from: data),
      info.ProductName?.contains("Jellyfin") ?? true
    else { return }
    await found.add(DiscoveredServer(id: info.Id, name: info.ServerName, version: info.Version, url: address))
  }
}

private actor FoundServers {
  private var ids = Set<String>()
  private let onFound: (DiscoveredServer) -> Void

  init(onFound: @escaping (DiscoveredServer) -> Void) { self.onFound = onFound }

  func add(_ server: DiscoveredServer) {
    if ids.insert(server.id).inserted { onFound(server) }
  }
}

private enum Discovery {
  private struct Reply: Decodable { let Address: String }

  /// Yields each advertised address the moment its reply arrives.
  static func replies(from hosts: [String]) -> AsyncStream<String> {
    AsyncStream { continuation in
      DispatchQueue.global(qos: .userInitiated).async {
        defer { continuation.finish() }
        let descriptor = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
        guard descriptor >= 0 else { return }
        defer { close(descriptor) }

        let question = Array("Who is JellyfinServer?".utf8)
        var buffer = [UInt8](repeating: 0, count: 2048)
        var addresses = Set<String>()

        func listen(_ milliseconds: Int32) {
          var waiting = pollfd(fd: descriptor, events: Int16(POLLIN), revents: 0)
          guard poll(&waiting, 1, milliseconds) > 0 else { return }
          while true {
            let count = recv(descriptor, &buffer, buffer.count, MSG_DONTWAIT)
            guard count > 0 else { break }
            guard let reply = try? JSONDecoder().decode(Reply.self, from: Data(buffer[0..<count])) else { continue }
            let address = reply.Address.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if addresses.insert(address).inserted { continuation.yield(address) }
          }
        }

        // Asked twice: UDP can be lost, and the first round goes missing while iOS asks for permission.
        for _ in 0..<2 {
          for host in hosts {
            var target = sockaddr_in()
            target.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            target.sin_family = sa_family_t(AF_INET)
            target.sin_port = in_port_t(7359).bigEndian
            inet_pton(AF_INET, host, &target.sin_addr)
            withUnsafePointer(to: &target) { pointer in
              pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                _ = sendto(descriptor, question, question.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
              }
            }
            listen(1)
          }
          let deadline = Date().addingTimeInterval(1.5)
          while true {
            let remaining = deadline.timeIntervalSinceNow
            guard remaining > 0 else { break }
            listen(min(100, max(1, Int32(remaining * 1000))))
          }
        }
      }
    }
  }
}

private enum LocalNetwork {
  /// Addresses that share a network with this iPhone's Wi-Fi, limited to the nearest 254.
  static func hosts() -> [String] {
    var list: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&list) == 0 else { return [] }
    defer { freeifaddrs(list) }

    var hosts: [String] = []
    var cursor = list
    while let entry = cursor?.pointee {
      cursor = entry.ifa_next
      guard String(cString: entry.ifa_name).hasPrefix("en"),
        let address = entry.ifa_addr, address.pointee.sa_family == UInt8(AF_INET),
        let mask = entry.ifa_netmask,
        entry.ifa_flags & UInt32(IFF_UP) != 0
      else { continue }
      let own = ipv4(address)
      guard own >> 16 != 0xA9FE else { continue }  // self-assigned, so no network
      let network = max(ipv4(mask), 0xFFFF_FF00)
      let first = own & network
      let last = first | ~network
      guard last > first + 1 else { continue }
      for value in (first + 1)..<last {
        let host = "\(value >> 24).\(value >> 16 & 255).\(value >> 8 & 255).\(value & 255)"
        if !hosts.contains(host) { hosts.append(host) }
      }
    }
    return hosts
  }

  private static func ipv4(_ address: UnsafeMutablePointer<sockaddr>) -> UInt32 {
    address.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { UInt32(bigEndian: $0.pointee.sin_addr.s_addr) }
  }
}
