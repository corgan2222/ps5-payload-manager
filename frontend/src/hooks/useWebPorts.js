import { useEffect, useState } from 'react'
import { apiFetch } from '../utils/mutationRequest'
import { createRequestScope } from '../utils/requestScope'
import { webPortList } from '../utils/processPayload'

// The PS5's ports that serve a web page, with their titles ({port, title, pid?, name?} from /web_ports),
// then the reachable ports that gave no page on loopback ("other"), marked web: false. The PS5 looks
// in the background; while it does, ask again after a few seconds.
export default function useWebPorts(enabled = true) {
  const [ports, setPorts] = useState([])
  useEffect(() => {
    if (!enabled) return undefined
    const scope = createRequestScope()
    let timer = null
    const load = () => apiFetch('/web_ports', { signal: scope.signal, cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (scope.aborted) return
        if (Array.isArray(data?.ports)) setPorts(webPortList(data))
        timer = setTimeout(load, data?.scanning ? 5000 : 60000)
      })
      .catch(() => { if (!scope.aborted) timer = setTimeout(load, 60000) })
    load()
    return () => { clearTimeout(timer); scope.abort() }
  }, [enabled])
  return ports
}
