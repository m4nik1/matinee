import AVFoundation
import NitroModules
import VideoToolbox

final class HybridDeviceCodecs: HybridDeviceCodecsSpec {
  var hevc: Bool {
    #if targetEnvironment(simulator)
      return true  // Decoded in software, which the hardware check doesn't count.
    #else
      return VTIsHardwareDecodeSupported(kCMVideoCodecType_HEVC)
    #endif
  }
  var av1: Bool { VTIsHardwareDecodeSupported(kCMVideoCodecType_AV1) }
  var hdr: Bool { AVPlayer.eligibleForHDRPlayback }
}
