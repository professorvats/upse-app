import * as Select from '@radix-ui/react-select';
import { useCallback, useState } from 'react';
import { Icon } from './Icon';

interface DropdownOption { value: string; label: string; group?: string }

interface DropdownProps {
  id?: string;
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  compact?: boolean;
  disabled?: boolean;
}

export function Dropdown({ id, label, value, options, onChange, placeholder, compact, disabled }: DropdownProps) {
  const [portal, setPortal] = useState<HTMLDialogElement | null>(null);
  const captureTrigger = useCallback((button: HTMLButtonElement | null) => {
    if (button) setPortal(button.closest('dialog'));
  }, []);

  const groups = new Map<string, DropdownOption[]>();
  for (const option of options) {
    const key = option.group ?? '';
    const group = groups.get(key);
    if (group) group.push(option);
    else groups.set(key, [option]);
  }

  // Radix reserves an empty string for its placeholder. Prefix option keys so
  // an explicit empty filter ("All subjects") is also a selectable value.
  const selected = options.find(option => option.value === value);
  return (
    <Select.Root value={selected ? 'v:' + selected.value : ''} onValueChange={key => onChange(key.slice(2))} disabled={disabled || !options.length}>
      <Select.Trigger ref={captureTrigger} id={id} aria-label={label} className={'dropdown-trigger' + (compact ? ' dropdown-trigger--compact' : '')}>
        {compact && <Icon name="filter" />}
        <span className="dropdown-value"><Select.Value placeholder={placeholder} /></span>
        <Select.Icon className="dropdown-chevron"><Icon name="chevronDown" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portal ?? undefined}>
        <Select.Content position="popper" align={compact ? 'end' : 'start'} sideOffset={5} collisionPadding={10}
          className="dropdown-menu" aria-label={label}>
          <Select.ScrollUpButton className="dropdown-scroll"><Icon name="chevronUp" /></Select.ScrollUpButton>
          <Select.Viewport className="dropdown-options">
            {Array.from(groups, ([group, items]) => (
              <Select.Group key={group}>
                {group && <Select.Label className="dropdown-heading">{group}</Select.Label>}
                {items.map(item => (
                  <Select.Item key={item.value} value={'v:' + item.value} textValue={item.label} className="dropdown-option">
                    <Select.ItemText>{item.label}</Select.ItemText>
                    <Select.ItemIndicator><Icon name="check" /></Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Group>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="dropdown-scroll"><Icon name="chevronDown" /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
