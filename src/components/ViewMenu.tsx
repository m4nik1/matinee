import { Host, Image, Label, Menu, Picker } from '@expo/ui/swift-ui';
import { accessibilityLabel, contentShape, frame, pickerStyle, shapes, tag } from '@expo/ui/swift-ui/modifiers';

import { VIEWS, useShowsView, type View } from '@/lib/view';
import { colors } from '@/theme';

/** The system's own menu for choosing how shows are laid out. */
export function ViewMenu() {
  const { view, setView } = useShowsView();
  return (
    <Host matchContents alignment="trailing" colorScheme="dark">
      <Menu
        modifiers={[accessibilityLabel(`View, ${view.label}`)]}
        label={
          <Image
            systemName={view.icon}
            size={20}
            color={colors.blue}
            modifiers={[frame({ width: 44, height: 44, alignment: 'trailing' }), contentShape(shapes.rectangle())]}
          />
        }>
        <Picker label="View" selection={view.id} onSelectionChange={(id: View) => setView(id)} modifiers={[pickerStyle('inline')]}>
          {VIEWS.map(({ id, label, icon }) => (
            <Label key={id} title={label} systemImage={icon} modifiers={[tag(id)]} />
          ))}
        </Picker>
      </Menu>
    </Host>
  );
}
