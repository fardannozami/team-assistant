import type { JobFields } from './job-model.ts'

// Reads the fields of the form from a job page's text as copied from the browser (Ctrl+A, Ctrl+C), in the
// layout Upwork shows it. Only what is plainly on the page is filled; anything else stays empty for Claude.

export interface ExtractedPage { fields: JobFields; jobUrl?: string; platform?: 'Upwork' | 'Contra' }

const JUNK_TITLE = /^(upwork|contra|skip to content|home|hire talent|find work|pricing|log in|sign up|job details|summary)$/i
const DURATION = /^(?:(?:less|more) than\s+)?\d+(?:\s*(?:to|-|–)\s*\d+)?\+?\s*(?:months?|weeks?|days?)$/i
const DESC_END = [
  /^\$[\d,.]+(?:\s*[-–]\s*\$[\d,.]+)?$/, /^(?:hourly|fixed[- ]price)$/i, /hrs?\/week/i, DURATION, /^(?:entry(?: level)?|intermediate|expert)$/i,
  /experience level$/i, /^(?:project type|skills and expertise|mandatory skills|activity on this job|about the client)\b/i,
]

const unwrap = (value: string) => value.replace(/^\((.*)\)$/, '$1').trim()

export function extractPageText(text: string): ExtractedPage {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const find = (pattern: RegExp, from = 0, to = lines.length) => {
    for (let index = from; index < to; index++) if (pattern.test(lines[index])) return index
    return -1
  }
  const fields: JobFields = {}

  // The page in parts: the job itself, then the client, then the client's history (other jobs, other ratings).
  const aboutAt = find(/^about the client$/i)
  const historyAt = find(/^(?:client's recent history|other open jobs by this client|explore similar jobs)/i)
  const end = historyAt < 0 ? lines.length : historyAt
  const jobEnd = aboutAt < 0 ? end : aboutAt
  const clientLines = aboutAt < 0 ? [] : lines.slice(aboutAt, end)
  const clientText = clientLines.join('\n')
  const pageText = lines.slice(0, end).join('\n')

  // A value under a label: "Label: value" on one line, or the label alone with the value on the next.
  const labelled = (...labels: string[]) => {
    for (const label of labels) {
      const at = find(new RegExp(`^${label}\\s*:?(?:\\s+|$)`, 'i'), 0, end)
      if (at < 0) continue
      const inline = lines[at].replace(new RegExp(`^${label}\\s*:?\\s*`, 'i'), '')
      const value = unwrap(inline || lines[at + 1] || '')
      if (value) return value
    }
    return undefined
  }

  const postedAt = find(/^posted\s+\S/i, 0, jobEnd)
  if (postedAt >= 0) fields.postedAgo = lines[postedAt].replace(/^posted\s+/i, '')
  for (let index = postedAt - 1; index >= 0; index--) {
    if (lines[index].length > 5 && !JUNK_TITLE.test(lines[index])) { fields.title = lines[index]; break }
  }

  const summaryAt = find(/^summary$/i, 0, jobEnd)
  if (summaryAt >= 0) {
    const stop = DESC_END.map((pattern) => find(pattern, summaryAt + 1, jobEnd)).filter((at) => at >= 0)
    const desc = lines.slice(summaryAt + 1, stop.length ? Math.min(...stop) : jobEnd).join('\n')
    if (desc) fields.desc = desc
  }

  const jobLines = lines.slice(0, jobEnd)
  const typeAt = jobLines.findIndex((line) => /^(?:hourly|fixed[- ]price)$/i.test(line))
  if (typeAt >= 0) fields.budgetType = /^hourly$/i.test(jobLines[typeAt]) ? 'Hourly' : 'Fixed price'
  const budget = jobLines.find((line) => /^\$[\d,.]+(?:\s*[-–]\s*\$[\d,.]+)?$/.test(line))
  if (budget) fields.budget = fields.budgetType === 'Hourly' ? `${budget}/jam` : budget
  const duration = jobLines.find((line) => DURATION.test(line))
  if (duration) fields.duration = duration
  const level = jobLines.find((line) => /^(?:entry(?: level)?|intermediate|expert)(?: experience level)?$/i.test(line))
  const connects = text.match(/send a proposal for:?\s*(\d+)\s*connects/i)
  const levelParts = [level?.replace(/\s*experience level$/i, ''), connects && `${connects[1]} connects`].filter(Boolean)
  if (levelParts.length) fields.level = levelParts.join(' · ')

  if (clientLines.length) {
    if (/payment method verified|payment verified/i.test(clientText)) fields.payVerified = 'Ya'
    else if (/payment (?:method )?(?:not verified|unverified)/i.test(clientText)) fields.payVerified = 'Tidak'
    const spent = clientText.match(/(\$[\d.,]+\s*[KMB]?\+?)\s+total spent/i)
    if (spent) fields.spent = spent[1].replace(/\s+/g, '')
    const hireRate = clientText.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*hire rate/i)
    if (hireRate) fields.hireRate = `${hireRate[1]}%`
    const rating = clientText.match(/rating is\s*(\d(?:\.\d+)?)\s*out of 5/i) ?? clientText.match(/(\d(?:\.\d+)?)\s*(?:\/\s*5|out of 5)/i)
    const reviews = clientText.match(/of\s+(\d+)\s+reviews?/i)
    if (rating) fields.rating = reviews ? `${rating[1]} (${reviews[1]} reviews)` : rating[1]
    const posted = clientText.match(/(\d{1,5})\s+jobs?\s+posted/i)
    if (posted) fields.posted = posted[1]
    // The country, then the city with the client's local time on the next line.
    const cityAt = clientLines.findIndex((line) => /\s\d{1,2}:\d{2}\s*[AP]M$/i.test(line))
    if (cityAt > 0) {
      const city = clientLines[cityAt].replace(/\s+\d{1,2}:\d{2}\s*[AP]M$/i, '')
      const country = clientLines[cityAt - 1]
      fields.location = /^[A-Za-z][A-Za-z .'-]{1,40}$/.test(country) && !/reviews?|rating|verified/i.test(country) ? `${city}, ${country}` : city
    }
    const note = [clientText.match(/member since [^\n]+/i)?.[0], clientText.match(/\d+\s+hires?,\s*\d+\s+active/i)?.[0], clientText.match(/\d+\s+open jobs?/i)?.[0]]
    if (note.some(Boolean)) fields.clientNote = note.filter(Boolean).join(' · ')
  }

  const proposals = labelled('Proposals')
  if (proposals) fields.proposals = proposals
  const interviewing = labelled('Interviewing', 'Interviews')
  if (interviewing) fields.interviewing = interviewing
  const invites = labelled('Invites sent', 'Invites')
  if (invites) fields.invites = invites
  const lastViewed = labelled('Last viewed by client')
  if (lastViewed) fields.lastViewed = lastViewed

  const linkAt = find(/^job link$/i, 0, end)
  const link = (linkAt >= 0 ? lines[linkAt + 1] : undefined) ?? pageText.match(/https?:\/\/(?:www\.)?upwork\.com\/jobs\/\S+/i)?.[0]
  const jobUrl = link && /^https?:\/\/\S+$/i.test(link) ? link : undefined
  const platform = /upwork\.com|\bconnects\b/i.test(text) ? 'Upwork' : /contra\.com/i.test(text) ? 'Contra' : undefined

  return { fields, ...(jobUrl ? { jobUrl } : {}), ...(platform ? { platform } : {}) }
}
