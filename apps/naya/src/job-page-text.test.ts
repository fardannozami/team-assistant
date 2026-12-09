import { describe, expect, it } from 'vitest'
import { extractPageText } from './pages/jobs/page-text.ts'

const UPWORK_FIXED = `UI/UX Designer for SaaS Dashboard and Landing Page Redesign
Posted yesterday
Worldwide

Summary
We run a B2B SaaS for logistics companies. We need a UI/UX designer to redesign our web app dashboard.
Please share SaaS or dashboard work.

$2,000.00

Fixed-price
Intermediate
I am looking for a mix of experience and value
Skills and Expertise
User Interface Design
Figma
Send a proposal for: 20 Connects
Available Connects: 24
About the client
Payment method verified
Phone number verified
Rating is 5.0 out of 5.
5.0
5.00 of 3 reviews
POL
Gliwice 9:29 AM
9 jobs posted
34% hire rate, 4 open jobs
$900 total spent
3 hires, 0 active
Member since Mar 3, 2026
Activity on this job
Bid range

Median:
$2,000
Proposals
(30)

Invites
(0)

Interviews
(0)
Offers
(0)
Last viewed by client: 1 min ago
Job link
https://www.upwork.com/jobs/~022130328777009904370
Copy link
Client's recent history (3)
AI Automation developer for Telegram bot
Rating is 4.0 out of 5.
Oct 2026 - Oct 2026
Fixed-price $450.00
Other open jobs by this Client (3)
Mobile App Developer for React Native MVP (iOS & Android) Hourly`

describe('job page text', () => {
  it('fills the form from a pasted Upwork fixed-price page', () => {
    expect(extractPageText(UPWORK_FIXED)).toEqual({
      platform: 'Upwork',
      jobUrl: 'https://www.upwork.com/jobs/~022130328777009904370',
      fields: {
        title: 'UI/UX Designer for SaaS Dashboard and Landing Page Redesign',
        postedAgo: 'yesterday',
        desc: 'We run a B2B SaaS for logistics companies. We need a UI/UX designer to redesign our web app dashboard.\nPlease share SaaS or dashboard work.',
        budgetType: 'Fixed price',
        budget: '$2,000.00',
        level: 'Intermediate · 20 connects',
        payVerified: 'Ya',
        spent: '$900',
        hireRate: '34%',
        rating: '5.0 (3 reviews)',
        posted: '9',
        location: 'Gliwice, POL',
        clientNote: 'Member since Mar 3, 2026 · 3 hires, 0 active · 4 open jobs',
        proposals: '30',
        interviewing: '0',
        invites: '0',
        lastViewed: '1 min ago',
      },
    })
  })

  it('reads hourly posts with labels on one line and leaves the unknown empty', () => {
    const page = extractPageText(`React developer
Posted 2 hours ago
Summary
Build a dashboard.
$25.00 - $40.00
Hourly
1 to 3 months
Expert
Proposals: 10 to 15
Interviewing: 2
Invites sent: 4`)
    expect(page.fields).toEqual({
      title: 'React developer', postedAgo: '2 hours ago', desc: 'Build a dashboard.', budgetType: 'Hourly', budget: '$25.00 - $40.00/jam',
      duration: '1 to 3 months', level: 'Expert', proposals: '10 to 15', interviewing: '2', invites: '4',
    })
    expect(page.jobUrl).toBeUndefined()
  })
})
