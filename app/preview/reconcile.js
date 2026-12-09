import { ViewPolicy } from './policy.js'
import { cellsFor } from './records.js'

function side(model, viewId, collection, accession) {
  const view = model.views.get(viewId)
  if (!view) {
    return { available: false, reason: '存档中没有该视图，无法核对。', viewTitle: null, cells: [] }
  }
  const policy = new ViewPolicy(model, view)
  const keys = policy.detailKeys()
  if (!keys.length) {
    return {
      available: false,
      reason: view.actions.includes('inspect')
        ? '该视图没有允许核对的单件字段。'
        : '该视图未启用单件查看。',
      viewTitle: view.title,
      cells: []
    }
  }
  const row = collection.rows().find(item => item.accession === accession)
  if (!row) {
    return { available: false, reason: '登记簿中没有该登记号。', viewTitle: view.title, cells: [] }
  }
  return {
    available: true,
    reason: null,
    viewTitle: view.title,
    cells: cellsFor(row, keys, model)
  }
}

export function reconcileAccessions(collection) {
  return collection.rows().map(row => row.accession)
}

export function reconcileDetail(before, after, collection, viewId, accession) {
  return {
    viewId,
    accession,
    before: side(before, viewId, collection, accession),
    after: side(after, viewId, collection, accession)
  }
}
