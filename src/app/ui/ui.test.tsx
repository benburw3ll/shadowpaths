import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiFailure } from '../lib/api.ts'
import { TrustStrip } from './Badge.tsx'
import { ChoiceTiles } from './Choice.tsx'
import { Dial } from './Dial.tsx'
import { Loaded } from './States.tsx'
import { ToastProvider, useToast } from './Toast.tsx'

describe('the dial', () => {
  function Drive() {
    const [value, setValue] = useState(20)
    return <Dial label="Drive" value={value} onChange={setValue} min={10} max={60} step={5} unit="min" presets={[20, 40]} />
  }

  it('moves a step at a time and stops at its ends', async () => {
    render(<Drive />)
    const dial = screen.getByRole('slider', { name: 'Drive' })
    await userEvent.click(screen.getByRole('button', { name: 'More drive' }))
    expect(dial.getAttribute('aria-valuetext')).toBe('25 min')
    dial.focus()
    await userEvent.keyboard('{End}{ArrowRight}')
    expect(dial.getAttribute('aria-valuenow')).toBe('60')
    expect(screen.getByRole('button', { name: 'More drive' }).hasAttribute('disabled')).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: '40' }))
    expect(dial.getAttribute('aria-valuenow')).toBe('40')
  })
})

describe('choosing one of a few', () => {
  it('starts with no answer, and the arrow keys move it', async () => {
    const onChange = vi.fn()
    const options = [
      { value: 'loved', label: 'Loved' },
      { value: 'fine', label: 'Fine' },
    ] as const
    render(<ChoiceTiles label="How was it?" options={options} value={undefined} onChange={onChange} />)
    expect(screen.queryByRole('radio', { checked: true })).toBeNull()
    await userEvent.tab()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('fine')
  })
})

describe('the trust strip', () => {
  it('says what is not known, and leaves nothing blank', () => {
    render(<TrustStrip parking={null} access="view-only" dogs="unknown" />)
    expect(screen.getAllByRole('definition').map((el) => el.textContent)).toEqual(['Not known', 'Look from the road', 'Not known'])
  })
})

describe('what a query shows', () => {
  it("says today's free limit is used up, asks once and offers no button to ask again", async () => {
    const ask = vi.fn(() => Promise.reject(new ApiFailure('error', 'Used up.', 429, 'limit_reached')))
    function Rows() {
      const query = useQuery({ queryKey: ['rows'], queryFn: ask, retry: (count, error) => !(error instanceof ApiFailure) && count < 2 })
      return <Loaded query={query}>{() => <p>Rows</p>}</Loaded>
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Rows />
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('heading', { name: "Today's free limit is used up" })).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    expect(ask).toHaveBeenCalledOnce()
  })
})

describe('a toast', () => {
  it('puts it back on Undo, once', async () => {
    const onUndo = vi.fn()
    function Saver() {
      const toast = useToast()
      return (
        <button type="button" onClick={() => toast({ text: 'Walk saved', onUndo })}>
          Save
        </button>
      )
    }
    render(
      <ToastProvider>
        <Saver />
      </ToastProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onUndo).toHaveBeenCalledOnce()
    expect(screen.queryByText('Walk saved')).toBeNull()
  })
})
