/**
 * Export tableur : Excel (.xlsx, un onglet par tableau) ou CSV (un tableau par fichier).
 * Les tableaux sont construits ici, sans React ; le fichier .xlsx est écrit à la main (format Office Open XML)
 * et compressé avec fflate, chargé seulement au moment de l'export.
 */
import type { Account, AccountType } from '../data/db'
import { balanceOf, signed, type Data } from '../data/data'
import type { PeaData } from '../data/peaData'
import { cashEffect, KINDS } from './pea'
import { STATUS } from '../components/ui'

/* ---------- tableaux ---------- */

type ColType = 'text' | 'date' | 'money' | 'num'
type Cell = string | number | null
export interface Table { name: string; cols: [string, ColType][]; rows: Cell[][] }

/** Période : 'all', une année 'YYYY' ou un mois 'YYYY-MM'. */
export const inPeriod = (date: string, period: string) => period === 'all' || date.startsWith(period)

const ACC_TYPE: Record<AccountType, string> = {
  courant: 'Compte courant', epargne: 'Épargne', pea: 'PEA', especes: 'Espèces',
  titres: 'Compte-titres', assurance_vie: 'Assurance-vie', autre: 'Autre',
}
const eur = (cents: number) => cents / 100
const byDate = <T extends { date: string }>(a: T, b: T) => a.date.localeCompare(b.date)

export function txTable(d: Data, period: string): Table {
  const acc = (id: string | null | undefined) => (id ? d.accById.get(id)?.name ?? '' : '')
  return {
    name: 'Opérations',
    cols: [['Date', 'date'], ['Type', 'text'], ['Montant', 'money'], ['Devise', 'text'], ['Compte', 'text'], ['Catégorie', 'text'],
      ['Note', 'text'], ['Statut', 'text'], ['Pointée', 'text'], ['Voyage', 'text'], ['Montant en devise', 'money'], ['Devise étrangère', 'text'],
      ['Retrait vers', 'text']],
    rows: d.txs.filter((t) => inPeriod(t.date, period)).sort(byDate).map((t) => [
      t.date, t.kind === 'revenu' ? 'Revenu' : 'Dépense', eur(signed(t)), d.accById.get(t.account_id)?.currency ?? 'EUR',
      acc(t.account_id), d.catById.get(t.category_id)?.name ?? '', t.note, STATUS[t.status], t.pointed ? 'Oui' : '',
      t.trip_id ? d.tripById.get(t.trip_id)?.name ?? '' : '', t.fx_amount ? eur(t.fx_amount) : null, t.fx_currency ?? '',
      acc(t.cash_account_id),
    ]),
  }
}

export function transferTable(d: Data, period: string): Table {
  const acc = (id: string) => d.accById.get(id)
  return {
    name: 'Virements',
    cols: [['Date', 'date'], ['Compte débité', 'text'], ['Montant', 'money'], ['Devise', 'text'], ['Compte crédité', 'text'],
      ['Montant reçu', 'money'], ['Devise reçue', 'text'], ['Note', 'text'], ['Pointé', 'text']],
    rows: d.transfers.filter((t) => inPeriod(t.date, period)).sort(byDate).map((t) => [
      t.date, acc(t.from_id)?.name ?? '', eur(t.amount), acc(t.from_id)?.currency ?? 'EUR',
      acc(t.to_id)?.name ?? '', eur(t.to_amount), acc(t.to_id)?.currency ?? 'EUR', t.note, t.pointed ? 'Oui' : '',
    ]),
  }
}

export function peaTable(p: PeaData, period: string): Table {
  const plan = (id: string) => p.plans.find((x) => x.id === id)?.name ?? ''
  const asset = (id: string | null) => p.assetsSaved.find((a) => a.id === id)
  return {
    name: 'PEA',
    cols: [['Date', 'date'], ['PEA', 'text'], ['Type', 'text'], ['Titre', 'text'], ['Ticker', 'text'], ['Quantité', 'num'],
      ['Cours unitaire', 'num'], ['Montant brut', 'money'], ['Frais', 'money'], ['Effet sur les liquidités', 'money'], ['Note', 'text']],
    rows: p.ops.filter((o) => inPeriod(o.date, period)).sort(byDate).map((o) => {
      const trade = o.kind === 'achat' || o.kind === 'vente'
      return [
        o.date, plan(o.plan_id), KINDS[o.kind], trade ? asset(o.asset_id)?.name ?? '' : '', trade ? asset(o.asset_id)?.symbol ?? '' : '',
        trade ? o.qty : null, trade ? o.price_e4 / 10000 : null, eur(o.amount), trade ? eur(o.fees + o.tax) : null, eur(cashEffect(o)), o.note,
      ]
    }),
  }
}

/** Comptes avec leur solde à la fin de la période (aujourd'hui pour « Tout »). */
export function accountsTable(d: Data, period: string): Table {
  const upTo = period === 'all' ? undefined : period.length === 4 ? `${period}-12-31` : `${period}-31`
  const sorted: Account[] = [...d.accounts].sort((a, b) => a.name.localeCompare(b.name))
  return {
    name: 'Comptes',
    cols: [['Compte', 'text'], ['Type', 'text'], ['Banque', 'text'], ['Devise', 'text'], ['Solde', 'money']],
    rows: sorted.map((a) => [a.name, ACC_TYPE[a.type], a.bank ?? '', a.currency, eur(balanceOf(a, d.txs, d.transfers, upTo))]),
  }
}

/* ---------- CSV (ouvre directement dans Excel en français) ---------- */

export function toCsv(t: Table) {
  const esc = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const cell = (v: Cell, type: ColType) => {
    if (v === null || v === '') return ''
    if (type === 'date' && typeof v === 'string') return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`
    if (typeof v === 'number') return String(type === 'money' ? v.toFixed(2) : v).replace('.', ',')
    return esc(v)
  }
  const lines = [t.cols.map(([h]) => esc(h)).join(';'), ...t.rows.map((r) => r.map((v, i) => cell(v, t.cols[i][1])).join(';'))]
  return '﻿' + lines.join('\r\n') // BOM : Excel reconnaît l'UTF-8 (accents)
}

/* ---------- Excel (.xlsx) ---------- */

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
const colName = (i: number) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s }
/** Date 'YYYY-MM-DD' → numéro de série Excel. */
const serial = (d: string) => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000

// Styles : 0 normal, 1 date, 2 montant (2 décimales), 3 en-tête en gras
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

function sheetXml(t: Table) {
  const str = (ref: string, v: string, s = 0) => `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`
  const head = `<row r="1">${t.cols.map(([h], i) => str(`${colName(i)}1`, h, 3)).join('')}</row>`
  const body = t.rows.map((r, ri) => {
    const n = ri + 2
    return `<row r="${n}">${r.map((v, i) => {
      const ref = `${colName(i)}${n}`, type = t.cols[i][1]
      if (v === null || v === '') return ''
      if (type === 'date' && typeof v === 'string') return `<c r="${ref}" s="1"><v>${serial(v)}</v></c>`
      if (typeof v === 'number') return `<c r="${ref}"${type === 'money' ? ' s="2"' : ''}><v>${v}</v></c>`
      return str(ref, v)
    }).join('')}</row>`
  }).join('')
  // largeur de colonne d'après le contenu le plus long (bornée)
  const widths = t.cols.map(([h, type], i) => Math.min(50, Math.max(h.length + 2, type === 'date' ? 12 : 0,
    ...t.rows.map((r) => String(r[i] ?? '').length + 2))))
  const last = `${colName(t.cols.length - 1)}${t.rows.length + 1}`
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${head}${body}</sheetData>
<autoFilter ref="A1:${last}"/>
</worksheet>`
}

export async function toXlsx(tables: Table[]): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate')
  const n = tables.length
  const ids = tables.map((_, i) => i + 1)
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${ids.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${tables.map((t, i) => `<sheet name="${xml(t.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<definedNames>${tables.map((t, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(t.name.slice(0, 31))}'!$A$1:$${colName(t.cols.length - 1)}$${t.rows.length + 1}</definedName>`).join('')}</definedNames>
</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${ids.map((i) => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('\n')}
<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
  }
  tables.forEach((t, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(t)) })
  return zipSync(files, { level: 6 })
}

/* ---------- téléchargement ---------- */

export function download(data: BlobPart, name: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
