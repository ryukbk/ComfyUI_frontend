import { assert, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { zClipboardItems } from '@comfyorg/graph-model/workflowSchema'
import { createTestSubgraphData } from '@/lib/litegraph/src/subgraph/__fixtures__/subgraphHelpers'
import { createUuidv4 } from '@/utils/uuid'

import { withValidSubgraphSlotIds } from './subgraphSlotIds'

/** Slot ids as a tool might write them: the subgraph's id with a counter, not a GUID. */
const notGuid = (n: number) =>
  `5b0c2e1a-3f6d-4c1e-9a7b-7d2f0e8c4-${String(n).padStart(2, '0')}`

function slot(id: string, name: string) {
  return { id, name, type: 'IMAGE', linkIds: [], localized_name: name }
}

function isGuid(value: unknown): boolean {
  return z.guid().safeParse(value).success
}

describe('withValidSubgraphSlotIds', () => {
  it('gives subgraph slots that are not GUIDs new ids, so the paste validates', () => {
    const definition = createTestSubgraphData({
      inputs: [slot(notGuid(1), 'images'), slot(notGuid(2), 'ref_image')],
      outputs: [slot(notGuid(3), 'images')]
    })
    const payload = { nodes: [], subgraphs: [definition] }
    expect(zClipboardItems.safeParse(payload).success).toBe(false)

    const repaired = withValidSubgraphSlotIds(payload)

    const parsed = zClipboardItems.safeParse(repaired)
    assert(parsed.success)
    const [subgraph] = parsed.data.subgraphs ?? []
    const ids = [...(subgraph.inputs ?? []), ...(subgraph.outputs ?? [])].map(
      (s) => s.id
    )
    expect(ids.every(isGuid)).toBe(true)
    expect(new Set(ids).size).toBe(3)
    expect(subgraph.inputs?.map((s) => s.name)).toEqual(['images', 'ref_image'])
    expect(subgraph.outputs?.map((s) => s.name)).toEqual(['images'])
    expect(subgraph.id).toBe(definition.id)
  })

  it('leaves the payload it was given unchanged', () => {
    const definition = createTestSubgraphData({
      inputs: [slot(notGuid(1), 'a')]
    })
    const payload = { subgraphs: [definition] }
    const before = structuredClone(payload)

    withValidSubgraphSlotIds(payload)

    expect(payload).toEqual(before)
  })

  it('keeps GUID slot ids, and returns a payload with nothing to repair as it is', () => {
    const valid = slot(createUuidv4(), 'kept')
    const definition = createTestSubgraphData({
      inputs: [valid, slot(notGuid(2), 'renewed')]
    })

    const repaired = withValidSubgraphSlotIds({ subgraphs: [definition] }) as {
      subgraphs: { inputs: { id: string }[] }[]
    }

    expect(repaired.subgraphs[0].inputs[0]).toBe(valid)
    expect(repaired.subgraphs[0].inputs[1].id).not.toBe(notGuid(2))

    const clean = {
      nodes: [],
      subgraphs: [createTestSubgraphData({ inputs: [valid] })]
    }
    expect(withValidSubgraphSlotIds(clean)).toBe(clean)
    const noSubgraphs = { nodes: [] }
    expect(withValidSubgraphSlotIds(noSubgraphs)).toBe(noSubgraphs)
  })

  it('repairs nested definitions too', () => {
    const inner = createTestSubgraphData({ outputs: [slot(notGuid(9), 'out')] })
    const outer = createTestSubgraphData({
      definitions: { subgraphs: [inner] }
    })

    const repaired = withValidSubgraphSlotIds({ subgraphs: [outer] }) as {
      subgraphs: {
        definitions: { subgraphs: { outputs: { id: string }[] }[] }
      }[]
    }

    expect(
      isGuid(repaired.subgraphs[0].definitions.subgraphs[0].outputs[0].id)
    ).toBe(true)
  })

  it.for([
    null,
    'text',
    3,
    [],
    { subgraphs: 'none' },
    { subgraphs: [null, 7] }
  ])('passes anything else through for the schema to judge: %j', (payload) => {
    expect(withValidSubgraphSlotIds(payload)).toBe(payload)
  })

  it('does not make a subgraph whose own id is not a GUID valid', () => {
    const payload = {
      subgraphs: [{ ...createTestSubgraphData(), id: 'invalid' }]
    }

    expect(
      zClipboardItems.safeParse(withValidSubgraphSlotIds(payload)).success
    ).toBe(false)
  })
})
