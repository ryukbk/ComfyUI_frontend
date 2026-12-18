import { z } from 'zod'

import { createUuidv4 } from '@/utils/uuid'

const zGuid = z.guid()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function withValidSlotIds(slots: unknown): unknown {
  if (!Array.isArray(slots)) return slots
  const next = slots.map((slot) =>
    !isRecord(slot) || zGuid.safeParse(slot.id).success
      ? slot
      : { ...slot, id: createUuidv4() }
  )
  return sameItems(next, slots) ? slots : next
}

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.every((item, index) => item === b[index])
}

function withValidDefinitions(subgraphs: unknown): unknown {
  if (!Array.isArray(subgraphs)) return subgraphs
  const next = subgraphs.map((subgraph) => {
    if (!isRecord(subgraph)) return subgraph
    const inputs = withValidSlotIds(subgraph.inputs)
    const outputs = withValidSlotIds(subgraph.outputs)
    const definitions = isRecord(subgraph.definitions)
      ? withValidSubgraphSlotIds(subgraph.definitions)
      : subgraph.definitions
    if (
      inputs === subgraph.inputs &&
      outputs === subgraph.outputs &&
      definitions === subgraph.definitions
    )
      return subgraph
    return { ...subgraph, inputs, outputs, definitions }
  })
  return sameItems(next, subgraphs) ? subgraphs : next
}

/**
 * The clipboard payload with a new UUID on every subgraph input and output
 * whose id is not a GUID, so it passes zClipboardItems.
 *
 * A workflow loads with such ids (written by hand or by tools, often derived
 * from the subgraph's id), but copying one of its subgraph nodes then fails
 * to paste with "Invalid GUID". A slot id only identifies the slot in memory
 * — links refer to slots by index — and a paste builds new definitions, so the
 * copy can take new ids. Valid ids, and payloads without subgraphs, are
 * returned as they are.
 */
export function withValidSubgraphSlotIds(payload: unknown): unknown {
  if (!isRecord(payload)) return payload
  const subgraphs = withValidDefinitions(payload.subgraphs)
  return subgraphs === payload.subgraphs ? payload : { ...payload, subgraphs }
}
