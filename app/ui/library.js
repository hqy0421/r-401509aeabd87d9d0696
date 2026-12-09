import { action, element, facts, heading, makeTable, notice, rowOf, selectField } from './elements.js'

const changeLabels = {
  added: '新增', removed: '移除', edited: '修改',
  title: '标题', kind: '类型', pageSize: '每页', groupBy: '分组字段',
  columns: '表列', details: '单件字段', actions: '允许操作',
  order: '默认次序', measure: '盘点口径'
}

function changeRows(items) {
  return items.map(item => [
    item.key,
    changeLabels[item.kind] ?? item.kind,
    item.changed.map(key => changeLabels[key] ?? key).join('、') || '整项'
  ])
}

function sideCard(title, side) {
  const card = element('article', 'reconcile-side')
  card.append(heading(4, title))
  if (!side.available) {
    card.append(notice(side.reason, true))
    return card
  }
  card.append(
    element('p', 'hint', '视图：' + side.viewTitle),
    facts(side.cells.map(cell => [cell.label, cell.text]))
  )
  return card
}

export class LibraryPanel {
  constructor(workspace, restored) {
    this.workspace = workspace
    this.restored = restored
    this.root = element('section', 'panel library')
    this.message = element('div')
    this.list = element('div')
    this.body = element('div')
    this.name = element('input')
    this.name.type = 'text'
    this.name.maxLength = 32
    this.name.setAttribute('aria-label', '存档名称')
    this.name.placeholder = '存档名称'
    this.save = action('保存副本', () => this.saveCopy())
    this.root.append(heading(2, '本地副本'), rowOf(this.name, this.save), this.message, this.list, this.body)
    this.lastRevision = null
    this.lastReady = null
    this.comparison = null
    this.refresh()
  }

  notify(result, success) {
    this.message.replaceChildren(notice(result.ok ? success : result.reason, !result.ok))
  }

  saveCopy() {
    const result = this.workspace.save(this.name.value)
    this.notify(result, '已保存配置副本。')
    if (result.ok) {
      this.name.value = ''
      this.showList()
    }
  }

  describe(name) {
    const info = this.workspace.vault.describe(name)
    if (!info.ok) {
      this.notify(info)
      return
    }
    this.body.replaceChildren(
      heading(3, name),
      facts([
        ['文档', info.title],
        ['版本', info.version],
        ['字段', info.fields.join('、')],
        ['视图', info.views.join('、')],
        ['保存时间', new Date(info.saved).toLocaleString()]
      ])
    )
  }

  reconcilePanel() {
    const { name } = this.comparison
    const options = this.workspace.reconcileViewIds(name)
    const panel = element('div', 'reconcile')
    panel.append(heading(4, '逐件核对（存档与现行草稿）'))
    if (!options.ids.length || !options.accessions.length) {
      panel.append(notice('存档无法读取，暂不能核对。', true))
      return panel
    }
    const fallbackView = this.workspace.preview?.view?.id ?? this.workspace.review.model.start
    const selectedView = options.ids.includes(fallbackView)
      ? fallbackView
      : this.workspace.review.model.start
    const draftViews = this.workspace.review.model.views
    const viewOptions = options.ids.map(id => {
      const view = draftViews.get(id)
      return { value: id, label: view ? view.title : id + '（仅存档）' }
    })
    const viewSelect = selectField('核对视图', viewOptions, selectedView)
    const focused = this.workspace.preview?.selected
    const firstAccession = options.accessions.includes(focused) ? focused : options.accessions[0]
    const itemSelect = selectField('登记号', options.accessions.map(id => ({ value: id, label: id })), firstAccession)
    const show = () => {
      const result = this.workspace.reconcile(name, viewSelect.input.value, itemSelect.input.value)
      if (!result.ok) {
        this.notify(result)
        return
      }
      const grid = element('div', 'reconcile-grid')
      grid.append(
        sideCard('存档 · ' + name, result.before),
        sideCard('现行草稿', result.after)
      )
      const existing = panel.querySelector('.reconcile-grid')
      if (existing) existing.replaceWith(grid)
      else panel.append(grid)
    }
    const apply = action('并看详情', show)
    apply.id = 'reconcile-apply'
    panel.append(rowOf(viewSelect.wrap, itemSelect.wrap, apply))
    show()
    return panel
  }

  renderComparison(result) {
    const body = element('div', 'comparison')
    body.append(heading(3, '从“' + result.name + '”到当前草稿'))
    const { fields, views, properties } = result.changes
    if (!fields.length && !views.length && !properties.length) {
      body.append(notice('两份配置的生效契约一致。'))
    }
    if (properties.length) {
      body.append(makeTable(['属性', '存档', '草稿'], properties.map(item => [item.key, item.before, item.after])))
    }
    if (fields.length) {
      body.append(heading(4, '字段变化'), makeTable(['字段', '状态', '内容'], changeRows(fields)))
    }
    if (views.length) {
      body.append(heading(4, '视图变化'), makeTable(['视图', '状态', '内容'], changeRows(views)))
    }
    body.append(this.reconcilePanel())
    return body
  }

  compare(name) {
    const result = this.workspace.compare(name)
    if (result.ok) {
      this.comparison = result
      this.body.replaceChildren(this.renderComparison(result))
    } else {
      this.comparison = null
      this.notify(result)
    }
  }

  load(name) {
    const result = this.workspace.restore(name)
    this.notify(result, '副本已载入并重新审查。')
    if (result.ok) this.restored()
  }

  askRemove(name) {
    const prompt = element('p', null, '删除本浏览器中的“' + name + '”？')
    const remove = action('确认删除', () => {
      const result = this.workspace.vault.remove(name)
      this.notify(result, '已移除副本。')
      this.body.replaceChildren()
      this.showList()
    })
    this.body.replaceChildren(prompt, rowOf(remove, action('取消', () => this.body.replaceChildren())))
  }

  showList() {
    const result = this.workspace.vault.list()
    if (!result.ok) {
      this.list.replaceChildren(notice(result.reason, true))
      return
    }
    if (!result.entries.length) {
      this.list.replaceChildren(element('p', 'empty', '本浏览器尚无配置副本。'))
      return
    }
    const rows = result.entries.map(item => {
      const commands = rowOf(
        action('摘要', () => this.describe(item.name), { disabled: item.damaged }),
        action('与草稿比较', () => this.compare(item.name), { disabled: item.damaged || !this.workspace.current() }),
        action('载入', () => this.load(item.name), { disabled: item.damaged }),
        action('删除', () => this.askRemove(item.name))
      )
      return [item.name, item.damaged ? '格式异常' : item.length, commands]
    })
    this.list.replaceChildren(makeTable(['名称', '字符数', '操作'], rows))
  }

  refresh(force = false) {
    const revision = this.workspace.revision
    const ready = this.workspace.current()
    this.save.disabled = !ready
    if (force || revision !== this.lastRevision || ready !== this.lastReady) {
      this.body.replaceChildren()
      this.comparison = null
      this.showList()
    }
    this.lastRevision = revision
    this.lastReady = ready
  }
}
