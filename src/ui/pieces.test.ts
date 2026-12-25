import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Done, Grow } from './flow'
import { Button } from './form'
import { WaitApp, WaitBoard, WaitCustomerPage, WaitFrame, WaitJob, WaitPage, WaitPaper, WaitRows } from './Waiting'

const html = (type: ComponentType<any>, props = {}, ...children: unknown[]) => renderToStaticMarkup(h(type, props, ...(children as [])))

describe('a button', () => {
  it('keeps its words while it works and when it worked', () => {
    for (const icon of [undefined, 'plus']) for (const state of [{ busy: true }, { done: true }]) expect(html(Button, { icon, ...state }, 'Save')).toContain('Save')
  })
  it('says that it works, and only then', () => {
    expect(html(Button, { busy: true }, 'Save')).toContain('aria-busy="true"')
    expect(html(Button, { done: true }, 'Save')).not.toContain('aria-busy=')
  })
  it('shows one sign at a time', () => {
    expect(html(Button, { icon: 'close', busy: true, done: true }).match(/<svg/g)).toHaveLength(1)
  })
})
describe('an outline', () => {
  it('says it once to a screen reader, and hides its shapes', () => {
    for (const Shape of [WaitRows, WaitPaper, WaitJob, WaitBoard, WaitPage]) {
      const page = html(Shape, { says: 'Opening', board: true })
      expect(page.match(/role="status"/g)).toHaveLength(1)
      expect(page.match(/Opening/g)).toHaveLength(1)
      expect(page).toContain('aria-hidden="true"')
    }
  })
  it('fits in the HTML of the live site, which refuses inline styles', () => {
    for (const Shape of [WaitApp, WaitFrame, WaitCustomerPage]) expect(html(Shape, { logo: '/logo.svg' })).not.toMatch(/style=|<script|<style/)
  })
  it('shows the customer nothing of the program', () => {
    expect(html(WaitCustomerPage)).not.toMatch(/NEVORA|<img/i)
  })
})
it('a closed box has nothing inside, unless its fields stay in the form', () => {
  expect(html(Grow, {}, null)).toBe('<div class="grow-box"></div>')
  expect(html(Grow, { open: false, keep: true }, 'field')).toContain('field')
})
it('the mark is only a picture, because the words say it', () => expect(html(Done, { big: true })).toContain('aria-hidden="true"'))
