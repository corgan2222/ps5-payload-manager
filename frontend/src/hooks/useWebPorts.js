import { useEffect, useState } from 'react'
import { apiFetch } from '../utils/mutationRequest'
import { createRequestScope } from '../utils/requestScope'
import { webPortList } from '../utils/processPayload'

// The PS5's ports that serve a web page, with their titles ({port, title, pid?, name?} from /web_ports),
// then the reachable ports that gave no page on loopback ("other"), marked web: false. The PS5 looks
// in the background; while it does, ask again after a few seconds. It keeps a result for 5 minutes;
// a new rescanKey (above 0) asks it once to look again (opening the list, its refresh).
export default function useWebPorts(enabled = true, rescanKey = 0) {
  const [ports, setPorts] = useState([])
  useEffect(() => {
    if (!enabled) return undefined
    const scope = createRequestScope()
    let timer = null
    let rescan = rescanKey > 0
    const load = () => apiFetch(rescan ? '/web_ports?rescan=1' : '/web_ports', { signal: scope.signal, cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (scope.aborted) return
        rescan = false
        if (Array.isArray(data?.ports)) setPorts(webPortList(data))
        timer = setTimeout(load, data?.scanning ? 5000 : 60000)
      })
      .catch(() => { if (!scope.aborted) timer = setTimeout(load, 60000) })
    load()
    return () => { clearTimeout(timer); scope.abort() }
  }, [enabled, rescanKey])
  return ports
}
