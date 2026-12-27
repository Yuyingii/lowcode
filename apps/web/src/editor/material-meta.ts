import type {
  MaterialMeta,
  MaterialRecord,
  MaterialVersion,
  PageSchema,
} from '../types';

export function findMaterial(
  materials: MaterialRecord[],
  componentName: string,
): MaterialRecord | undefined {
  return materials.find((m) => m.code === componentName);
}

function pickVersion(
  material: MaterialRecord,
  version?: string,
): MaterialVersion | undefined {
  if (version) {
    const exact = material.versions.find((v) => v.version === version);
    if (exact) return exact;
  }
  return (
    material.versions.find((v) => v.version === material.latestVersion) ??
    material.versions[0]
  );
}

export function latestMaterialMeta(
  material: MaterialRecord,
): MaterialMeta | undefined {
  return pickVersion(material)?.metaJson;
}

export function findMaterialMeta(
  materials: MaterialRecord[],
  componentName: string,
  version?: string,
): MaterialMeta | undefined {
  const material = findMaterial(materials, componentName);
  if (!material) return undefined;
  return pickVersion(material, version)?.metaJson;
}

/** 选中节点对应 componentsMap 锁定的版本（拿不到则回退 latest） */
export function findNodeMaterialMeta(
  schema: PageSchema,
  nodeComponentName: string,
  materials: MaterialRecord[],
): MaterialMeta | undefined {
  const mapped = schema.componentsMap?.find(
    (item) => item.componentName === nodeComponentName,
  );
  return findMaterialMeta(materials, nodeComponentName, mapped?.version);
}

export function isContainerComponent(
  materials: MaterialRecord[],
  componentName: string,
): boolean {
  if (componentName === 'Page') return true;
  return !!findMaterialMeta(materials, componentName)?.container;
}

export function componentLabel(
  materials: MaterialRecord[],
  componentName: string,
): string {
  const material = findMaterial(materials, componentName);
  return material ? `${material.name}（${componentName}）` : componentName;
}
