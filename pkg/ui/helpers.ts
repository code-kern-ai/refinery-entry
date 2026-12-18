import {
  UiNode,
  UiNodeAnchorAttributes,
  UiNodeAttributes,
  UiNodeImageAttributes,
  UiNodeInputAttributes,
  UiNodeScriptAttributes,
  UiNodeTextAttributes,
} from "@ory/kratos-client"
import { FormEvent, MouseEvent } from "react"

// UI node helpers, ported from @ory/integrations/ui (Apache-2.0), which depends on the
// Ory Network SDK (@ory/client) and is not versioned with the self-hosted Ory stack.
export function isUiNodeAnchorAttributes(attrs: UiNodeAttributes): attrs is UiNodeAnchorAttributes & { node_type: "a" } {
  return attrs.node_type === "a"
}

export function isUiNodeImageAttributes(attrs: UiNodeAttributes): attrs is UiNodeImageAttributes & { node_type: "img" } {
  return attrs.node_type === "img"
}

export function isUiNodeInputAttributes(attrs: UiNodeAttributes): attrs is UiNodeInputAttributes & { node_type: "input" } {
  return attrs.node_type === "input"
}

export function isUiNodeTextAttributes(attrs: UiNodeAttributes): attrs is UiNodeTextAttributes & { node_type: "text" } {
  return attrs.node_type === "text"
}

export function isUiNodeScriptAttributes(attrs: UiNodeAttributes): attrs is UiNodeScriptAttributes & { node_type: "script" } {
  return attrs.node_type === "script"
}

export function getNodeId({ attributes }: UiNode): string {
  if (isUiNodeInputAttributes(attributes)) {
    return attributes.name
  }
  return (attributes as { id?: string }).id ?? ""
}

export function getNodeLabel(node: UiNode): string {
  const attributes = node.attributes
  if (isUiNodeAnchorAttributes(attributes)) {
    return attributes.title.text
  }
  if (isUiNodeImageAttributes(attributes)) {
    return node.meta.label?.text || ""
  }
  if (isUiNodeInputAttributes(attributes) && attributes.label?.text) {
    return attributes.label.text
  }
  return node.meta.label?.text || ""
}

export type ValueSetter = (
  value: string | number | boolean | undefined,
) => Promise<void>

export type FormDispatcher = (
  e: FormEvent<HTMLFormElement> | MouseEvent,
) => Promise<void>

export interface NodeInputProps {
  node: UiNode
  attributes: UiNodeInputAttributes
  value: any
  disabled: boolean
  dispatchSubmit: FormDispatcher
  setValue: ValueSetter
  visible: boolean
}
