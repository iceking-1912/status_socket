import React, { useEffect, useState, useRef } from 'react'
import { io } from 'socket.io-client'

// Tiny UI components
const Button = ({ children, ...props }) => (
  <button {...props} className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700">
    {children}
  </button>
)
const Select = (props) => (
  <select {...props} className="border px-2 py-1 rounded">
    {props.children}
  </select>
)
const Card = ({ children }) => (
  <div className="p-4 border rounded shadow-sm bg-white">{children}</div>
)

const SERVER = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000'

// Sample accounts for demo login (username/password)
const SAMPLE_ACCOUNTS = [
  { username: 'dr1', password: 'pass1', label: 'Dr 1 (clinic 100)' },
  { username: 'fd1', password: 'pass1', label: 'Frontdesk 1 (clinic 100)' },
  { username: 'dr2', password: 'pass2', label: 'Dr 2 (clinic 200)' },
]

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('ws_token'))
  const [user, setUser] = useState(null)
  const socketRef = useRef(null)
  const [appointments, setAppointments] = useState([])
  const [statusOptions] = useState(['BOOKED', 'ARRIVED', 'PENDING', 'COMPLETED', 'MISSED', 'IN_PROGRESS', 'IN_COMPLETE', 'CANCELLED'])
  const [paymentOptions] = useState(['PENDING','PAID'])
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // perform mock login to the server to obtain JWT
  const login = async (creds) => {
    try {
      const res = await fetch(`${SERVER}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creds),
      })
      const data = await res.json()
      if (res.ok && data && data.token) {
        localStorage.setItem('ws_token', data.token)
        setToken(data.token)
        setUser(data.user)
        return data.token
      }
      alert(data.error || 'Login failed')
      return null
    } catch (err) {
      console.error('login error', err)
      alert('Login error')
      return null
    }
  }

  // connect socket when token is available
  useEffect(() => {
    let socket
    if (!token) return
    socket = io(SERVER, { auth: { token } })
    socketRef.current = socket

    socket.on('connect', () => {
      console.log('connected', socket.id)
    })

    socket.on('user', (user) => {
      console.log('user event received', user)
      setUser(user)
    })


    socket.on('appointments:init', (list) => {
      setAppointments(list)
    })

    // server now sends minimal update payloads { id, status?, paymentStatus? }
    socket.on('appointments:update', (appt) => {
      setAppointments(prev => prev.map(a => a.id === appt.id ? { ...a, ...appt } : a))
    })

    socket.on('error', (e) => {
      console.error('socket error', e)
    })

    socket.on('disconnect', () => {
      console.log('disconnected')
      setAppointments([])
    })
    return () => socket.disconnect()
  }, [token])

  const updateStatus = (id, status) => {
    if (!socketRef.current) return
    socketRef.current.emit('appointments:update', { id, status })
    // optimistic update will be reconciled by server broadcast
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, status } : a))
  }

  const updatePayment = (id, paymentStatus) => {
    if (!socketRef.current) return
    socketRef.current.emit('appointments:update', { id, paymentStatus })
    setAppointments(prev => prev.map(a => a.id === id ? { ...a, paymentStatus } : a))
  }

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-3xl mx-auto">
        <Card>
          <h1 className="text-2xl font-bold mb-4">Clinic Appointments (Realtime)</h1>

          <div className="mb-4">
            {!token && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="md:col-span-2">
                  <div className="mb-2">Login</div>
                  <input className="border rounded px-2 py-1 w-full mb-2" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
                  <input type="password" className="border rounded px-2 py-1 w-full mb-2" placeholder="password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <div className="flex gap-2">
                    <Button onClick={() => login({ username, password })}>Login</Button>
                    <Button onClick={() => { setUsername('dr1'); setPassword('pass1'); }}>Fill Dr1</Button>
                    <Button onClick={() => { setUsername('fd1'); setPassword('pass1'); }}>Fill FD1</Button>
                  </div>
                </div>
                <div className="md:col-span-1">
                  <div className="mb-2">Sample accounts</div>
                  <div className="space-y-1">
                    {SAMPLE_ACCOUNTS.map(a => (
                      <div key={a.username} className="flex items-center justify-between border rounded p-2 bg-gray-50">
                        <div className="text-sm">{a.label}</div>
                        <Button onClick={() => login({ username: a.username, password: a.password })}>Use</Button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {token && user && <div className="flex items-center justify-between">
              <div>Logged in as <strong>{user.userId}</strong> ({user.role}) @ clinic {user.clinicId}</div>
              <div>
                <Button onClick={() => { localStorage.removeItem('ws_token'); setToken(null); setUser(null); setAppointments([]); if (socketRef.current) socketRef.current.disconnect(); }}>Logout</Button>
              </div>
            </div>}
          </div>

          <div className="space-y-3">
            {appointments.length === 0 && <div className="text-gray-500">No appointments yet (or not connected).</div>}

            {appointments.map((a) => (
              <div key={a.id} className="p-3 border rounded flex items-center justify-between bg-white">
                <div>
                  <div className="font-medium">{a.patientName}</div>
                  <div className="text-sm text-gray-500">{a.time} • <span className="capitalize">{a.status}</span></div>
                  <div className="text-sm text-gray-500">Payment: <strong>{a.paymentStatus ?? 'UNPAID'}</strong></div>
                </div>
                <div className="flex items-center gap-2">
                  <Select value={a.status} onChange={(e) => updateStatus(a.id, e.target.value)}>
                    {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
                  </Select>
                  <Select value={a.paymentStatus ?? 'UNPAID'} onChange={(e) => updatePayment(a.id, e.target.value)}>
                    {paymentOptions.map(p => <option key={p} value={p}>{p}</option>)}
                  </Select>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
