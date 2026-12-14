import { useState } from 'react'
import { Check, Palette } from 'lucide-react'
import { Panel } from './base'
const themes = [
  ['graphite', '石墨青柠', '#101113', '#17181b', '#c2f873', '#b696ff'],
  ['ocean', '深海蓝', '#0b1221', '#121e32', '#69bbff', '#6ce3d3'],
  ['orchid', '星夜紫', '#15111f', '#211b30', '#c5a3ff', '#ff95ae'],
  ['copper', '琥珀棕', '#181411', '#241e19', '#ffb66b', '#7ad7bf'],
  ['frost', '冰川白', '#f1f5fb', '#ffffff', '#1767c5', '#8846c5'],
  ['sage', '浅松绿', '#edf4f1', '#ffffff', '#097558', '#a55a36'],
  ['sand', '暖沙米', '#f7f4ed', '#fffdf8', '#99510e', '#4970b3'],
]
function apply(id: string) {
  let root = document.documentElement
  let t = themes.find((x) => x[0] === id) || themes[0]
  root.dataset.theme = t[0]
  root.classList.toggle('light', themes.indexOf(t) > 3)
  ;['--bg', '--card', '--lime', '--second'].forEach((v, i) => root.style.setProperty(v, t[i + 2]))
  localStorage.setItem('appearance', t[0])
}
apply(localStorage.getItem('appearance') || 'graphite')
export function Themes() {
  let [selected, set] = useState(document.documentElement.dataset.theme)
  return (
    <Panel title="外观与配色" extra={<Palette />}>
      <div className="swatches">
        {themes.map(([id, name, bg, card, accent, secondary]) => (
          <button
            aria-pressed={selected === id}
            key={id}
            onClick={() => {
              apply(id)
              set(id)
            }}
          >
            <div className="preview" style={{ background: bg }}>
              <div style={{ background: card }}>
                <b style={{ background: accent }} />
                <b style={{ background: secondary }} />
              </div>
            </div>
            <div className="row">
              {name}
              {selected === id && <Check />}
            </div>
          </button>
        ))}
      </div>
    </Panel>
  )
}
