import { expect, test } from 'vitest'
import { moveTask, reindex, type WorkflowTask } from './workflowLayout'

function task(id: string, wave: number, order: number): WorkflowTask {
  return {
    id,
    title: id,
    prompt: '',
    repository_id: '',
    repository_name: '',
    execution_wave: wave,
    sort_order: order,
    status: 'QUEUED',
  }
}

test('moveTask reorders within a wave and reindexes sort_order', () => {
  const result = moveTask(
    [task('a', 1, 0), task('b', 1, 1), task('c', 1, 2)],
    'c',
    'a',
  )
  expect(result.map(({ id, sort_order }) => [id, sort_order])).toEqual([
    ['c', 0],
    ['a', 1],
    ['b', 2],
  ])
})

test('dropping onto the current wave column moves the task to the end', () => {
  const result = moveTask(
    [task('a', 1, 0), task('b', 1, 1), task('c', 1, 2)],
    'a',
    'wave-1',
  )
  expect(result.map(({ id, sort_order }) => [id, sort_order])).toEqual([
    ['b', 0],
    ['c', 1],
    ['a', 2],
  ])
})

test('moveTask moves between waves and compacts empty wave numbers', () => {
  const result = moveTask(
    [task('a', 1, 0), task('b', 1, 1), task('c', 2, 0), task('d', 3, 0)],
    'b',
    'd',
  )
  expect(
    result.map(({ id, execution_wave, sort_order }) => [
      id,
      execution_wave,
      sort_order,
    ]),
  ).toEqual([
    ['a', 1, 0],
    ['c', 2, 0],
    ['b', 3, 0],
    ['d', 3, 1],
  ])
})

test('reindex normalizes sparse wave and sort order values', () => {
  expect(reindex([task('later', 4, 7), task('first', 2, 3)])).toMatchObject([
    { id: 'first', execution_wave: 1, sort_order: 0 },
    { id: 'later', execution_wave: 2, sort_order: 0 },
  ])
})
