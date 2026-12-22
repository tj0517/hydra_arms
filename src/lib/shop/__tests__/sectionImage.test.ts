import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FULL_HEIGHT, HALF_HEIGHT, MAX_IMAGE_WIDTH, frameRequest, fullWidthFrames, sourceArea } from '../sectionImage'

const image = (size: string, extra = {}) => ({ asset: { _ref: `image-abc123-${size}-jpg` }, ...extra })
const FREE = { minRatio: 0.1, maxRatio: 10 }

test('sourceArea: size from the asset id, Studio crop applied; null without a file', () => {
  assert.deepEqual(sourceArea(image('1920x600')), { left: 0, top: 0, width: 1920, height: 600, focalX: 960, focalY: 300 })
  const cropped = sourceArea(image('1000x1000', { crop: { left: 0.1, right: 0.2, top: 0, bottom: 0.5 }, hotspot: { x: 0.3, y: 0.2 } }))
  assert.deepEqual(cropped, { left: 100, top: 0, width: 700, height: 500, focalX: 300, focalY: 200 })
  for (const empty of [undefined, null, {}, { asset: null }, { _type: 'image', hotspot: { x: 0.5, y: 0.5 } }]) assert.equal(sourceArea(empty), null)
})

test('a 1920×600 banner is requested whole at 1440 px (no lost sides), never wider than the file', () => {
  const frame = fullWidthFrames(HALF_HEIGHT)[2]
  const r = frameRequest(sourceArea(image('1920x600'))!, frame)
  assert.equal(r.ratio, 3.2)
  assert.equal(r.widths.at(-1), 1920)
  assert.equal(frame.sizes(r.ratio), 'max(100vw, 1664px)') // painted 520 px high → 1664 px wide
})

test('request width is capped and the aspect is clamped to what the box can show', () => {
  const [phone, , desktop] = fullWidthFrames(FULL_HEIGHT)
  const area = sourceArea(image('6000x3000'))!
  assert.equal(frameRequest(area, desktop).widths.at(-1), MAX_IMAGE_WIDTH)
  assert.equal(frameRequest(area, phone).ratio, 0.8)
  assert.equal(frameRequest(area, phone).widths.at(-1), 2400) // 3000 px high × 0.8
})

test('focal point: centred by the crop, or kept in view at the edge of the file', () => {
  const at = (x: number, y: number) => sourceArea(image('2000x1000', { hotspot: { x, y } }))!
  const square = { minRatio: 1, maxRatio: 1 }
  assert.equal(frameRequest(at(0.5, 0.5), square).position, '50% 50%')
  assert.equal(frameRequest(at(0.95, 0.5), square).position, '90% 50%') // crop 1000–2000, focal 1900
  assert.equal(frameRequest(at(0.7, 0.2), FREE).position, '70% 20%') // nothing cropped
})
