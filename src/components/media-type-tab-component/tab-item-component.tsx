import React from 'react';

interface TabItemComponentProps {
  icon: React.ReactNode;
  checked: boolean;
  onClick: () => void;
}

export const TabItemComponent: React.FC<TabItemComponentProps> = (props: TabItemComponentProps) => {
  return (
    <div
      onClick={props.onClick}
      style={{
        width: '28px',
        height: '28px',
        borderRadius: '8px',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        transition: 'background .15s, color .15s',
        background: props.checked ? 'var(--primary-soft)' : 'var(--panel)',
        color: props.checked ? 'var(--primary)' : 'var(--ink-3)',
        border: `1px solid ${props.checked ? 'var(--primary-border)' : 'var(--line)'}`,
      }}
    >
      {props.icon}
    </div>
  );
};
