import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { render, OperatorLogin, BrowserRouter, App } = vi.hoisted(() => ({
  render: vi.fn(),
  OperatorLogin: () => null,
  BrowserRouter: () => null,
  App: () => null,
}))
vi.mock('react-dom/client', () => ({ default: { createRoot: () => ({ render }) } }))
vi.mock('../src/components/OperatorLogin', () => ({ default: OperatorLogin }))
vi.mock('../src/lib/router', () => ({ BrowserRouter }))
vi.mock('../src/App', () => ({ default: App }))

beforeEach(() => {
  vi.resetModules()
  render.mockClear()
  document.body.innerHTML = '<div id="root"></div>'
})
afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.body.innerHTML = ''
})

it.each([
  ['/', '/'],
  ['/coinbase/DOGE-USD/config', '/coinbase/DOGE-USD/config'],
  ['/k8?exchange=coinbase&pair=BTC-USDC', '/'],
  ['/k8/invite#token=example', '/'],
  ['/k8/login-preview', '/'],
  ['/K8/', '/'],
])('boots the operator app from %s at %s', async (url, expected) => {
  window.history.replaceState(null, '', url)
  await import('../src/main.jsx')
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(expected)
  expect(render).toHaveBeenCalledTimes(1)
  const login = render.mock.calls[0][0].props.children
  expect(login.type).toBe(OperatorLogin)
  expect(login.props.children.type).toBe(BrowserRouter)
  expect(login.props.children.props.children.type).toBe(App)
})
