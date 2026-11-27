import { Flex, Typography } from "antd";
import React from "react";

interface RecordItemComponentProps {
  checked: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}

export const RecordItemComponent: React.FC<RecordItemComponentProps> = (props: RecordItemComponentProps) => {
  return (
    <div
      onClick={props.onClick}
      style={{
        width: '140px',
        height: '128px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        cursor: 'pointer',
        transition: 'background .15s, border-color .15s, box-shadow .15s',
        background: props.checked ? 'var(--primary-soft)' : 'var(--panel)',
        border: `1px solid ${props.checked ? 'var(--primary)' : 'var(--line)'}`,
        borderRadius: '12px',
        boxShadow: props.checked ? '0 0 0 3px rgba(59,130,246,.10)' : 'none',
      }}
    >
      <span style={{ color: props.checked ? 'var(--primary)' : 'var(--ink-2)' }}>
        {props.icon}
      </span>
      <Typography.Text
        style={{
          fontSize: '14px',
          fontWeight: 500,
          color: props.checked ? 'var(--primary)' : 'var(--ink-2)',
        }}
      >
        {props.label}
      </Typography.Text>
    </div>
  );
};
