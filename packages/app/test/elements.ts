type Props = {
  children?: unknown;
  onPress?: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  style?: unknown;
  data?: readonly unknown[];
  renderItem?: (info: { item: unknown }) => unknown;
};
type Element = { type: unknown; props: Props };

/** Every element in the tree, with the components in it rendered. None may use hooks. */
export function elements(node: unknown): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== "object" || node === null) return [];
  const { type, props } = node as Element;
  if (typeof type === "function") return elements((type as (p: Props) => unknown)(props));
  return [node as Element, ...elements(props.children)];
}

export const text = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  const props = (node as Element | null | undefined)?.props;
  return props ? text(props.children) : "";
};
