import type { CSSProperties, ReactNode } from 'react';
import type { ComponentRegistry } from './renderer.js';

type AnyProps = {
  className?: string;
  children?: ReactNode;
  [key: string]: any;
};

function cls(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export const registry: ComponentRegistry = {
  Page: ({ children, className, ...rest }: AnyProps) => (
    <main className={cls('page', className)} {...rest}>
      {children}
    </main>
  ),
  Container: ({
    children,
    style,
    className,
    ...rest
  }: AnyProps & { style?: CSSProperties }) => (
    <section className={className} style={style} {...rest}>
      {children}
    </section>
  ),
  Button: ({ text = '按钮', type = 'default', className, ...rest }: AnyProps) => (
    <button className={cls('btn', `btn-${type}`, className)} {...rest}>
      {text}
    </button>
  ),
  Text: ({ text = '', className, ...rest }: AnyProps) => (
    <span className={className} {...rest}>
      {text}
    </span>
  ),
};
