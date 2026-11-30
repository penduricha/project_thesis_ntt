// Convert a tiny subset of SVG shape notation to declarative Vue nodes.
// Do not use as a general-purpose SVG/HTML sanitizer: unrecognized input is
// rejected in its entirety, and only geometry attributes are accepted.
const attributes = {
  path: new Set(['d']),
  rect: new Set(['x', 'y', 'width', 'height', 'rx']),
  circle: new Set(['cx', 'cy', 'r']),
  line: new Set(['x1', 'y1', 'x2', 'y2']),
  polyline: new Set(['points']),
}
const pathValue = /^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/
const numericValue = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/
const pointValue = /^[0-9.,+\-\s]+$/

export function iconShapes(value) {
  if (typeof value !== 'string' || !value || value.length > 4096) return []
  if (!value.startsWith('<')) return pathValue.test(value) ? [{ tag: 'path', attrs: { d: value } }] : []
  const shape = /<(path|rect|circle|line|polyline)((?:\s+[a-zA-Z0-9]+="[^"]*")*)\s*\/>/gy
  const attribute = /\s+([a-zA-Z0-9]+)="([^"]*)"/gy
  const result = []
  let offset = 0
  while (offset < value.length) {
    shape.lastIndex = offset
    const match = shape.exec(value)
    if (!match) return []
    const tag = match[1], source = match[2], attrs = {}
    let attrOffset = 0
    while (attrOffset < source.length) {
      attribute.lastIndex = attrOffset
      const entry = attribute.exec(source)
      if (!entry) return []
      const [, name, content] = entry
      const pattern = name === 'd' ? pathValue : name === 'points' ? pointValue : numericValue
      if (!attributes[tag].has(name) || Object.hasOwn(attrs, name) || !pattern.test(content)) return []
      attrs[name] = content
      attrOffset = attribute.lastIndex
    }
    result.push({ tag, attrs })
    offset = shape.lastIndex
  }
  return result
}
