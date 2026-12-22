import type { CSSProperties, ReactNode } from 'react';
import type { ComponentRegistry } from './renderer.js';

export const registry: ComponentRegistry = {
  Page: ({ children }: { children?: ReactNode }) => (
    <main className="page">{children}</main>
  ),
  Container: ({
    children,
    style,
  }: {
    children?: ReactNode;
    style?: CSSProperties;
  }) => <section style={style}>{children}</section>,
  Button: ({
    text = '按钮',
    type = 'default',
  }: {
    text?: string;
    type?: string;
  }) => <button className={`btn btn-${type}`}>{text}</button>,
  Text: ({ text = '' }: { text?: string }) => <span>{text}</span>,
};
