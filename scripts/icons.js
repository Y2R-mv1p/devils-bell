import sharp from 'sharp'
import * as icons from 'lucide'
import { writeFile, readFile } from 'node:fs/promises'

const logo = await readFile('public/bell.svg')
const bell = await sharp(logo).resize(850).png().toBuffer()
await sharp(
  Buffer.from(
    '<svg width="1024" height="1024"><rect width="1024" height="1024" rx="236" fill="#18191f"/></svg>',
  ),
)
  .composite([{ input: bell }])
  .png()
  .toFile('public/icon.png')
const names =
  'LayoutDashboard Folders Radio TowerControl BellRing History SlidersHorizontal Settings Plus ArrowUpRight ChevronRight ChevronDown ChevronLeft CalendarDays ScanLine Radar Pause Play CircleCheck Check X Search ExternalLink Clock3 Trash2 Pencil Save FlaskConical ShieldCheck Eye EyeOff Moon Sun Monitor Smartphone Globe Languages LockKeyhole FileText LibraryBig Layers3 BookOpen CircleAlert TriangleAlert Activity Cpu Zap Rss BookMarked Send RefreshCw Menu Inbox Dot ArrowRight RadioTower Timer ListFilter Download Sparkles Info ScanSearch CircleHelp Ellipsis FolderOpen KeyRound Bell MessagesSquare Database RotateCw Power CircleDashed Telescope'.split(
    ' ',
  )
const paths = names.map((name) => {
  if (!icons[name]) throw Error(name)
  const content = icons[name]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')
  return '<symbol id="' + name + '" viewBox="0 0 24 24">' + content + '</symbol>'
})
await writeFile(
  'public/icons.svg',
  '<svg xmlns="http://www.w3.org/2000/svg">' + paths.join('\n') + '</svg>\n',
)
