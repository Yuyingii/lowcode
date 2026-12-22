export interface SchemaNode {
  id: string;
  componentName: string;
  props?: Record<string, unknown>;
  children?: SchemaNode[];
}

export interface ComponentsMapItem {
  componentName: string;
  package?: string;
  version?: string;
}

export interface PageSchema {
  version?: string;
  componentsMap?: ComponentsMapItem[];
  componentsTree?: SchemaNode[];
}
