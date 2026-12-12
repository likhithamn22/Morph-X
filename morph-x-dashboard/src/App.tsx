import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  Activity, AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp,
  Camera, ChevronRight, CircleStop, Crosshair, Gauge, History, LayoutDashboard,
  Map, PanelTop, Pause, Play, Radio, RotateCcw, Settings, ShieldAlert,
  Trash2, Download, Maximize2, Video, Image, Aperture, Wifi, WifiOff
} from 'lucide-react'
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts'
import './App.css'

type Page =
  | 'Overview'
  | 'Live Camera'
  | 'Live Robot Mapping'
  | 'AI Person Detection'
  | 'Human Detection Alerts'
  | 'Animal Detection'
  | 'Obstacle Monitoring'
  | 'HC-SR04 Telemetry'
  | 'Robot Controls'
  | 'Hardware Connection'
  | 'Mission and Alert History'
  | 'Settings'
  | 'Judges Demonstration'
  | 'Live Camera'
  | 'Adaptive Mechanism'
  | 'Recordings'
type Mode = 'SIMULATION' | 'REAL HARDWARE'
type EventItem = { id: number; time: string; category: string; text: string }
type LibraryItem = { name: string; kind: 'photo' | 'video'; url: string; time: number }
type Detection = {
  name: string
  confidence: number
  box: { x1: number; y1: number; x2: number; y2: number }
}

const navItems: { label: Page; icon: typeof Activity }[] = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Live Camera', icon: Camera },
  { label: 'Live Robot Mapping', icon: Map },
  { label: 'AI Person Detection', icon: Aperture },
  { label: 'Human Detection Alerts', icon: AlertTriangle },
  { label: 'Animal Detection', icon: Activity },
  { label: 'Obstacle Monitoring', icon: Crosshair },
  { label: 'HC-SR04 Telemetry', icon: Gauge },
  { label: 'Robot Controls', icon: Radio },
  { label: 'Hardware Connection', icon: Wifi },
  { label: 'Mission and Alert History', icon: History },
  { label: 'Settings', icon: Settings },
]

const API = 'http://127.0.0.1:5000'

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [mode, setMode] = useState<Mode>(() => localStorage.getItem('morphx-mode') as Mode || 'SIMULATION')
  const [emergency, setEmergency] = useState(false)
  const [cameraActive, setCameraActive] = useState(false)
  const [browserCameraActive, setBrowserCameraActive] = useState(false)
  const [cameraStatus, setCameraStatus] = useState('CAMERA OFF')
  const [cameraError, setCameraError] = useState('')
  const [phoneUrl, setPhoneUrl] = useState(() => localStorage.getItem('morphx-phone-url') || '')
  const [movement, setMovement] = useState('STOPPED')
  const [panelCommand, setPanelCommand] = useState('STOPPED')
  const [espConnected, setEspConnected] = useState(false)
  const [espIp, setEspIp] = useState(() => localStorage.getItem('morphx-esp-ip') || '192.168.4.1')
  const [distance, setDistance] = useState<number | null>(null)
  const warningDistance = 40
  const dangerDistance = 20
  const [library, setLibrary] = useState<LibraryItem[]>([])
  const [recording, setRecording] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [events, setEvents] = useState<EventItem[]>([
    { id: 1, time: new Date().toLocaleTimeString(), category: 'System', text: 'Dashboard started' },
  ])
  const [mapPose, setMapPose] = useState({ xCm: 0, yCm: 0, heading: 0, travelledCm: 0 })
  const [mapPath, setMapPath] = useState<{ x: number; y: number }[]>([])
  const [mapZoom, setMapZoom] = useState(1)
  const [leftSpeed, setLeftSpeed] = useState(20)
  const [rightSpeed, setRightSpeed] = useState(20)
  const [wheelbase, setWheelbase] = useState(18)
  const [startingHeading, setStartingHeading] = useState(0)
  const [distanceHistory, setDistanceHistory] = useState<{ t: number; cm: number }[]>([])
  const [lastTelemetryUpdate, setLastTelemetryUpdate] = useState<string>('WAITING FOR ROBOT DATA')
  const [leftPwm, setLeftPwm] = useState(0)
  const [rightPwm, setRightPwm] = useState(0)
  const videoRef = useRef<HTMLImageElement>(null)
  const browserCameraActiveRef = useRef(false)
  const lastEspSuccessRef = useRef(0)
  const previousEspConnectedRef = useRef(false)
  const previousObstacleRef = useRef<string>('SENSOR UNAVAILABLE')
  const [detections, setDetections] = useState<Detection[]>([])
  const [detectionEnabled, setDetectionEnabled] = useState(false)
  const [detectionError, setDetectionError] = useState('')
  const [confidenceThreshold, setConfidenceThreshold] = useState(40)
  const [detectionTimestamp, setDetectionTimestamp] = useState('')
  const [detectionCooldown, setDetectionCooldown] = useState(30)
  const [humanAlerts, setHumanAlerts] = useState<{ id: number; time: string; confidence: number; acknowledged: boolean }[]>([])
  const [animalAlerts, setAnimalAlerts] = useState<{ id: number; time: string; name: string; confidence: number; acknowledged: boolean }[]>([])
  const [recordingElapsed, setRecordingElapsed] = useState(0)
  const [recordingPaused, setRecordingPaused] = useState(false)
  const [audioEnabled, setAudioEnabled] = useState(false)
  const [alertVolume, setAlertVolume] = useState(60)
  const [cameraConnection, setCameraConnection] = useState<'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING'>('DISCONNECTED')
  const [simRunning, setSimRunning] = useState(false)
  const [simSpeed, setSimSpeed] = useState(1)
  const [muted, setMuted] = useState(false)
  const lastHumanAlertRef = useRef(0)
  const lastAnimalAlertRef = useRef(0)
  const dangerLatchedRef = useRef(false)
  const lastAutoStopRef = useRef(0)

  const logEvent = (text: string, category = 'Control') => {
    setEvents(prev => [{ id: Date.now(), time: new Date().toLocaleTimeString(), category, text }, ...prev])
  }

  const integratePose = (
    leftPwm: number,
    rightPwm: number,
    elapsedSeconds: number,
    direction: string,
  ) => {
    if (elapsedSeconds <= 0) return
    const lDuty = Math.max(-255, Math.min(255, leftPwm))
    const rDuty = Math.max(-255, Math.min(255, rightPwm))
    let leftSigned = lDuty
    let rightSigned = rDuty
    if (direction.includes('BACK')) {
      leftSigned = -Math.abs(leftSigned)
      rightSigned = -Math.abs(rightSigned)
    } else if (direction.includes('LEFT')) {
      leftSigned = -Math.abs(leftSigned)
      rightSigned = Math.abs(rightSigned)
    } else if (direction.includes('RIGHT')) {
      leftSigned = Math.abs(leftSigned)
      rightSigned = -Math.abs(rightSigned)
    } else if (!direction.includes('FORWARD')) {
      leftSigned = 0
      rightSigned = 0
    }

    const leftVelocityCmS = (leftSigned / 255) * leftSpeed
    const rightVelocityCmS = (rightSigned / 255) * rightSpeed
    const linearVelocity = (leftVelocityCmS + rightVelocityCmS) / 2
    const angularVelocity = wheelbase > 0
      ? (rightVelocityCmS - leftVelocityCmS) / wheelbase
      : 0

    setMapPose(previous => {
      let headingRad = (previous.heading * Math.PI) / 180
      if (previous.heading === 0 && startingHeading !== 0) headingRad = (startingHeading * Math.PI) / 180
      headingRad += angularVelocity * elapsedSeconds
      const travelled = linearVelocity * elapsedSeconds
      const next = {
        xCm: Math.max(-180, Math.min(180, previous.xCm + travelled * Math.cos(headingRad))),
        yCm: Math.max(-180, Math.min(180, previous.yCm + travelled * Math.sin(headingRad))),
        heading: (headingRad * 180) / Math.PI,
        travelledCm: previous.travelledCm + Math.abs(travelled),
      }
      setMapPath(path => [...path.slice(-199), { x: next.xCm, y: next.yCm }])
      return next
    })
  }

  useEffect(() => {
    refreshLibrary()
  }, [])

  useEffect(() => {
    const interval = window.setInterval(async () => {
      try {
        const status = await fetch(`${API}/api/phone-camera/status`).then(r => r.json())
        if (!browserCameraActiveRef.current) {
          setCameraActive(status.active)
          setCameraStatus(status.active ? 'CAMERA ACTIVE' : 'CAMERA OFF')
          setCameraConnection(status.active ? 'CONNECTED' : status.error ? 'DISCONNECTED' : 'DISCONNECTED')
        }
        if (status.active) setCameraError('')
      } catch { setCameraStatus('CAMERA SERVICE OFFLINE') }
      if (mode === 'SIMULATION') {
        setDistance(prev => prev === null ? 48 : Math.max(8, Math.min(180, prev + (Math.random() - 0.5) * 8)))
        setEspConnected(false)
        setLeftPwm(movement.includes('LEFT') ? -150 : movement.includes('RIGHT') ? 150 : movement === 'STOPPED' ? 0 : 150)
        setRightPwm(movement.includes('RIGHT') ? -150 : movement.includes('LEFT') ? 150 : movement === 'STOPPED' ? 0 : 150)
      } else {
        try {
          const esp = await fetch(`${API}/api/esp32/status?ip=${encodeURIComponent(espIp)}`).then(r => r.json())
          setEspConnected(esp.connected)
          if (esp.connected && !previousEspConnectedRef.current) logEvent('Robot connected', 'ESP32')
          if (!esp.connected && previousEspConnectedRef.current) logEvent('Robot disconnected', 'ESP32')
          previousEspConnectedRef.current = esp.connected
          if (esp.connected) {
            lastEspSuccessRef.current = Date.now()
            setDistance(typeof esp.distance === 'number' ? esp.distance : null)
            setLastTelemetryUpdate(new Date().toLocaleTimeString())
            const data = esp.data || {}
            const direction = typeof data.direction === 'string'
              ? data.direction
              : typeof data.movement === 'string' ? data.movement : 'STOP'
            setMovement(direction)
            if (typeof data.panel_command === 'string') setPanelCommand(data.panel_command)
            setLeftPwm(Number(data.leftPwm ?? data.left_pwm ?? 0))
            setRightPwm(Number(data.rightPwm ?? data.right_pwm ?? 0))
            integratePose(
              Number(data.leftPwm ?? data.left_pwm ?? 0),
              Number(data.rightPwm ?? data.right_pwm ?? 0),
              mode === 'REAL HARDWARE' ? 0.5 : 0,
              direction,
            )
          } else {
            setDistance(null)
            setMovement('STOPPED')
          }
        } catch {
          setEspConnected(false)
          setDistance(null)
          setMovement('STOPPED')
        }
      }
    }, mode === 'REAL HARDWARE' ? 500 : 1000)
    return () => window.clearInterval(interval)
  }, [mode, espIp])

  useEffect(() => {
    localStorage.setItem('morphx-mode', mode)
  }, [mode])

  useEffect(() => {
    if (mode !== 'REAL HARDWARE' || distance === null) return
    if (distance < 20) {
      if (!dangerLatchedRef.current && Date.now() - lastAutoStopRef.current > 3000) {
        dangerLatchedRef.current = true
        lastAutoStopRef.current = Date.now()
        setMovement('STOPPED')
        logEvent(`Critical obstacle: ${distance.toFixed(1)} cm — emergency stop sent`, 'Danger')
        if (audioEnabled && !muted) {
          const context = new AudioContext()
          const oscillator = context.createOscillator()
          const gain = context.createGain()
          oscillator.frequency.value = 660
          gain.gain.value = (alertVolume / 100) * 0.16
          oscillator.connect(gain)
          gain.connect(context.destination)
          oscillator.start()
          oscillator.stop(context.currentTime + 0.6)
        }
        void fetch(`${API}/api/esp32/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip: espIp, command: 'stop', emergency: true }),
        }).catch(() => undefined)
      }
    } else if (distance > 24) {
      dangerLatchedRef.current = false
    }
  }, [distance, mode, espIp, muted, audioEnabled, alertVolume])

  useEffect(() => {
    if (mode !== 'SIMULATION' || !simRunning) return
    const timer = window.setInterval(() => {
      const direction = movement.toUpperCase()
      const pwm = direction === 'STOPPED' ? 0 : 180
      integratePose(pwm * simSpeed, pwm * simSpeed, 0.1, direction)
    }, 100)
    return () => window.clearInterval(timer)
  }, [mode, movement, leftSpeed, rightSpeed, wheelbase, startingHeading, simRunning, simSpeed])

  useEffect(() => {
    if (!browserCameraActive) return
    if (videoRef.current) videoRef.current.src = `${API}/api/phone-camera/stream`
  }, [browserCameraActive, page])

  useEffect(() => {
    if (!detectionEnabled || !browserCameraActive) return
    let cancelled = false
    const sample = async () => {
      if (cancelled) return
      try {
        const response = await fetch(`${API}/api/detection/frame?confidence=${confidenceThreshold / 100}`, {
          method: 'POST',
        })
        const data = await response.json()
        if (!cancelled) {
          setDetections(Array.isArray(data.detections) ? data.detections : [])
          if (data.timestamp) setDetectionTimestamp(data.timestamp)
          const person = (Array.isArray(data.detections) ? data.detections : []).find((item: Detection) => item.name === 'person')
          if (person && Date.now() - lastHumanAlertRef.current > detectionCooldown * 1000) {
            lastHumanAlertRef.current = Date.now()
            logEvent(`Human detected (${person.confidence.toFixed(1)}% confidence)`, 'Human Alert')
            setHumanAlerts(alerts => [{
              id: Date.now(),
              time: new Date().toLocaleTimeString(),
              confidence: person.confidence,
              acknowledged: false,
            }, ...alerts].slice(0, 50))
            if (audioEnabled && !muted) {
              const context = new AudioContext()
              const oscillator = context.createOscillator()
              const gain = context.createGain()
              oscillator.frequency.value = 880
              gain.gain.value = (alertVolume / 100) * 0.12
              oscillator.connect(gain)
              gain.connect(context.destination)
              oscillator.start()
              oscillator.stop(context.currentTime + 0.35)
            }
          }
          const animalNames = new Set(['cat','dog','bird','horse','sheep','cow','elephant','bear','zebra','giraffe'])
          const animal = (Array.isArray(data.detections) ? data.detections : []).find((item: Detection) => animalNames.has(item.name))
          if (animal && Date.now() - lastAnimalAlertRef.current > detectionCooldown * 1000) {
            lastAnimalAlertRef.current = Date.now()
            logEvent(`${animal.name} detected (${animal.confidence.toFixed(1)}% confidence)`, 'Animal Alert')
            setAnimalAlerts(alerts => [{
              id: Date.now(),
              time: new Date().toLocaleTimeString(),
              name: animal.name,
              confidence: animal.confidence,
              acknowledged: false,
            }, ...alerts].slice(0, 50))
            if (audioEnabled && !muted) {
              const context = new AudioContext()
              const oscillator = context.createOscillator()
              const gain = context.createGain()
              oscillator.frequency.value = 520
              gain.gain.value = (alertVolume / 100) * 0.12
              oscillator.connect(gain)
              gain.connect(context.destination)
              oscillator.start()
              oscillator.stop(context.currentTime + 0.45)
            }
          }
          if (data.error) setDetectionError(data.error)
        }
      } catch {
        if (!cancelled) setDetectionError('AI detection service is unavailable')
      }
    }
    const timer = window.setInterval(sample, 900)
    void sample()
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [detectionEnabled, browserCameraActive, confidenceThreshold, muted, detectionCooldown, audioEnabled, alertVolume])

  useEffect(() => {
    localStorage.setItem('morphx-esp-ip', espIp)
  }, [espIp])

  useEffect(() => {
    localStorage.setItem('morphx-phone-url', phoneUrl)
  }, [phoneUrl])

  useEffect(() => {
    if (!recording || recordingPaused) return
    const timer = window.setInterval(() => setRecordingElapsed(value => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [recording, recordingPaused])

  useEffect(() => {
    if (mode !== 'REAL HARDWARE') return
    const watchdog = window.setInterval(async () => {
      if (movement !== 'STOPPED' && Date.now() - lastEspSuccessRef.current > 2500) {
        setEspConnected(false)
        setMovement('STOPPED')
        setDistance(null)
        await fetch(`${API}/api/esp32/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip: espIp, command: 'stop', emergency: true }),
        }).catch(() => undefined)
      }
    }, 250)
    return () => window.clearInterval(watchdog)
  }, [mode, movement, espIp])

  useEffect(() => {
    const keyCommands: Record<string, [string, string]> = {
      w: ['forward', 'MOVING FORWARD'], ArrowUp: ['forward', 'MOVING FORWARD'],
      s: ['backward', 'MOVING BACKWARD'], ArrowDown: ['backward', 'MOVING BACKWARD'],
      a: ['left', 'TURNING LEFT'], ArrowLeft: ['left', 'TURNING LEFT'],
      d: ['right', 'TURNING RIGHT'], ArrowRight: ['right', 'TURNING RIGHT'],
    }
    const held = new Set<string>()
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const command = keyCommands[key]
      if (!command || held.has(key) || (page !== 'Robot Controls' && page !== 'Judges Demonstration')) return
      event.preventDefault()
      held.add(key)
      void sendRobotCommand(command[0], command[1])
    }
    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if (!keyCommands[key]) return
      held.delete(key)
      if (held.size === 0) void stopRobot()
    }
    const onBlur = () => {
      held.clear()
      void stopRobot()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [page, mode, espConnected, espIp, emergency])

  useEffect(() => {
    if (distance !== null) setDistanceHistory(prev => [...prev.slice(-29), { t: Date.now(), cm: distance }])
  }, [distance])

  useEffect(() => {
    if (mode !== 'REAL HARDWARE') return
    const nextObstacle = obstacleStatus
    if (previousObstacleRef.current !== nextObstacle) {
      if (nextObstacle.includes('OBSTACLE')) logEvent(nextObstacle, 'Obstacle')
      previousObstacleRef.current = nextObstacle
    }
  }, [distance, dangerDistance, warningDistance, mode])

  const refreshLibrary = async () => {
    try {
      const data = await fetch(`${API}/api/library`).then(r => r.json())
      setLibrary(data.items || [])
    } catch { setLibrary([]) }
  }

  const testAlertSound = () => {
    setAudioEnabled(true)
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = 700
    gain.gain.value = (alertVolume / 100) * 0.12
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.35)
  }

  const startCamera = async () => {
    setCameraError('')
    setCameraStatus('STARTING...')
    setCameraConnection('RECONNECTING')
    setPreviewLoading(true)
    try {
      if (!phoneUrl) throw new Error('Configure the Android/IP Webcam stream URL in Settings.')
      const response = await fetch(`${API}/api/phone-camera/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: phoneUrl }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Phone camera unavailable')
      browserCameraActiveRef.current = true
      setBrowserCameraActive(true)
      setCameraConnection('CONNECTED')
      setCameraActive(true); setCameraStatus('CAMERA ACTIVE')
      setPreviewLoading(false)
      logEvent('Phone camera started', 'Camera')
    } catch (e) {
      browserCameraActiveRef.current = false
      setBrowserCameraActive(false)
      setCameraConnection('DISCONNECTED')
      setCameraActive(false); setCameraStatus('CAMERA OFF')
      setPreviewLoading(false)
      setCameraError(e instanceof Error ? e.message : 'Phone camera unavailable')
    }
  }

  const stopCamera = async () => {
    browserCameraActiveRef.current = false
    setBrowserCameraActive(false)
    setCameraConnection('DISCONNECTED')
    await fetch(`${API}/api/phone-camera/stop`, { method: 'POST' }).catch(() => undefined)
    setPreviewLoading(false)
    setCameraActive(false); setCameraStatus('CAMERA OFF')
    logEvent('Phone camera stopped', 'Camera')
  }

  const startDetection = async () => {
    setDetectionError('')
    try {
      const response = await fetch(`${API}/api/detection/start`, { method: 'POST' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load the YOLO model')
      setDetectionEnabled(true)
      logEvent('AI object detection started', 'AI Detection')
    } catch (error) {
      setDetectionEnabled(false)
      setDetectionError(error instanceof Error ? error.message : 'AI model loading failed')
    }
  }

  const stopDetection = async () => {
    await fetch(`${API}/api/detection/stop`, { method: 'POST' }).catch(() => undefined)
    setDetectionEnabled(false)
    setDetections([])
    setDetectionError('')
    logEvent('AI object detection stopped', 'AI Detection')
  }

  const capturePhoto = async () => {
    const data = await fetch(`${API}/api/camera/capture`, { method: 'POST' }).then(r => r.json()).catch(() => null)
    if (!data) { setCameraError('Phone camera service is offline'); return }
    if (data.ok) {
      await refreshLibrary()
      logEvent('Photo captured', 'Camera')
    } else {
      setCameraError(data.error || 'Phone camera frame unavailable')
    }
  }

  const toggleRecordingPause = async () => {
    if (!recording) return
    const endpoint = recordingPaused ? 'resume' : 'pause'
    const data = await fetch(`${API}/api/camera/record/${endpoint}`, { method: 'POST' }).then(r => r.json()).catch(() => null)
    if (data?.ok) setRecordingPaused(value => !value)
  }

  const toggleRecording = async () => {
    if (!recording) {
      const data = await fetch(`${API}/api/camera/record/start`, { method: 'POST' }).then(r => r.json()).catch(() => null)
      if (!data) { setCameraError('Phone camera service is offline'); return }
      if (!data.ok) { setCameraError(data.error || 'Recording unavailable'); return }
      setRecording(true)
      setRecordingPaused(false)
      setRecordingElapsed(0)
      logEvent('Video recording started', 'Camera')
    } else {
      await fetch(`${API}/api/camera/record/stop`, { method: 'POST' }).catch(() => undefined)
      setRecording(false)
      setRecordingPaused(false)
      setRecordingElapsed(0)
      await refreshLibrary()
      logEvent('Video recording stopped', 'Camera')
    }
  }

  const sendRobotCommand = async (command: string, label: string) => {
    if (emergency) return
    if (mode === 'REAL HARDWARE' && !espConnected) return
    setMovement(label)
    if (mode === 'REAL HARDWARE') await fetch(`${API}/api/esp32/command`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: espIp, command }),
    }).catch(() => undefined)
    logEvent(`Robot moved ${label.toLowerCase()}`)
  }

  const stopRobot = async (isEmergency = false) => {
    setMovement('STOPPED')
    if (isEmergency) setEmergency(true)
    if (mode === 'REAL HARDWARE') await fetch(`${API}/api/esp32/command`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: espIp, command: 'stop', emergency: isEmergency }),
    }).catch(() => undefined)
    logEvent(isEmergency ? 'Emergency stop activated' : 'Robot stopped', isEmergency ? 'Emergency' : 'Control')
  }

  const sendPanelCommand = async (command: 'expand' | 'contract' | 'stop') => {
    const label = command === 'expand' ? 'PANEL EXPAND COMMAND' : command === 'contract' ? 'PANEL CONTRACT COMMAND' : 'PANEL STOP COMMAND'
    setPanelCommand(label)
    if (mode === 'REAL HARDWARE' && espConnected) await fetch(`${API}/api/esp32/command`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip: espIp, command: `panel_${command}` }),
    }).catch(() => undefined)
    logEvent(`${command === 'stop' ? 'Panel stop command sent' : `${command} command sent`}`, 'Adaptive Mechanism')
  }

  const obstacleStatus = distance === null ? 'SENSOR UNAVAILABLE' : distance < 20 ? 'DANGER' : distance < 40 ? 'WARNING' : 'CLEAR'

  const renderStatusCard = (
    title: string,
    status: string,
    Icon: ComponentType<{ size?: number }>,
    tone = 'green',
  ) => (
    <div className="card status-card">
      <div className="card-head"><span>{title}</span><Icon size={18}/></div>
      <strong className={`status-pill ${tone}`}>{status}</strong>
    </div>
  )

  const pageTitle: Record<Page, string> = {
    Overview: 'Command Overview',
    'Live Robot Mapping': 'Live Robot Mapping',
    'AI Person Detection': 'AI Person Detection',
    'Human Detection Alerts': 'Human Detection Alerts',
    'Animal Detection': 'Animal Detection',
    'Obstacle Monitoring': 'Obstacle Monitoring',
    'HC-SR04 Telemetry': 'HC-SR04 Telemetry',
    'Robot Controls': 'Robot Controls',
    'Hardware Connection': 'Hardware Connection',
    'Mission and Alert History': 'Mission and Alert History',
    Settings: 'System Settings',
    'Live Camera': 'Robot-Mounted Phone Camera',
    'Adaptive Mechanism': 'Adaptive Mechanism',
    Recordings: 'Media Library',
    'Judges Demonstration': 'Judges Demonstration Mode',
  }

  const overview = () => (
    <div className="page-grid">
      <div className="cards-grid">
        {renderStatusCard('Robot connection', espConnected ? 'CONNECTED' : 'DISCONNECTED', Wifi, espConnected ? 'green' : 'red')}
        {renderStatusCard('ESP32 Wi-Fi', espConnected ? 'CONNECTED' : 'DISCONNECTED', Radio, espConnected ? 'green' : 'red')}
        {renderStatusCard('Phone camera', cameraStatus, Camera, cameraActive ? 'green' : 'red')}
        {renderStatusCard('Movement state', mode === 'SIMULATION' ? `${movement} · SIMULATED` : movement, Activity, movement === 'STOPPED' ? 'green' : 'blue')}
        {renderStatusCard('Side panel command', mode === 'SIMULATION' ? `${panelCommand} · SIMULATED` : panelCommand, PanelTop, 'blue')}
        {renderStatusCard('Ultrasonic distance', distance === null ? 'SENSOR UNAVAILABLE' : mode === 'SIMULATION' ? `${distance.toFixed(1)} cm · SIMULATED` : `${distance.toFixed(1)} cm`, Crosshair, distance === null ? 'red' : 'yellow')}
        {renderStatusCard('Obstacle status', mode === 'SIMULATION' ? `${obstacleStatus} · SIMULATED` : obstacleStatus, AlertTriangle, obstacleStatus === 'DANGER' ? 'red' : obstacleStatus === 'WARNING' ? 'yellow' : 'green')}
        {renderStatusCard('Operating mode', `${mode} MODE`, ShieldAlert, mode === 'SIMULATION' ? 'blue' : 'green')}
      </div>
      <div className="card events-card"><div className="card-title">Recent mission events</div>
        {events.slice(0, 6).map(e => <div className="event-row" key={e.id}><span className="event-dot"/><div><b>{e.text}</b><small>{e.category} · {e.time}</small></div></div>)}
      </div>
    </div>
  )

  const liveCamera = () => (
    <div className="camera-layout">
      <div className="card camera-card">
        <div className="camera-toolbar">
          <span className={browserCameraActive ? 'live-badge' : 'offline-badge'}>{browserCameraActive ? 'PHONE CAMERA LIVE — ROBOT-MOUNTED VIEW' : 'PHONE CAMERA OFFLINE'}</span>
          {browserCameraActive && <button className="icon-button" onClick={() => videoRef.current?.requestFullscreen()}><Maximize2 size={17}/></button>}
        </div>
        <div className="video-frame">
          {browserCameraActive ? <>
            {previewLoading && <div className="camera-loading">Loading phone camera feed...</div>}
            <img
              ref={videoRef}
              className="live-video"
              src={`${API}/api/phone-camera/stream`}
              onLoad={() => setPreviewLoading(false)}
              onError={() => setCameraError('Phone camera stream unavailable')}
              aria-label="Robot-mounted phone camera live view"
            />
            {detectionEnabled && <svg className="detection-overlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-label="AI detected objects">
              {detections.map((detection, index) => (
                <g key={`${detection.name}-${index}`}>
                  <rect
                    x={detection.box.x1}
                    y={detection.box.y1}
                    width={detection.box.x2 - detection.box.x1}
                    height={detection.box.y2 - detection.box.y1}
                    fill="none"
                    stroke={detection.name === 'person' ? '#ff5c68' : '#20d2ec'}
                    strokeWidth="0.004"
                  />
                  <text
                    x={detection.box.x1}
                    y={Math.max(0.02, detection.box.y1 - 0.01)}
                    fill="#67e8f9"
                    fontSize="0.018"
                  >{detection.name} {detection.confidence.toFixed(1)}%</text>
                </g>
              ))}
            </svg>}
          </> :
            <div className="camera-placeholder"><Camera size={54}/><b>Phone camera is stopped</b><span>Configure and connect the robot-mounted phone camera</span></div>}
        </div>
        {cameraError && <div className="error-banner"><AlertTriangle size={16}/>{cameraError}</div>}
      </div>
      <div className="card camera-controls">
        <div className="card-title">Camera controls</div>
        <label>Phone camera stream URL<input value={phoneUrl} onChange={e => setPhoneUrl(e.target.value)} placeholder="http://192.168.1.50:8080/video"/></label>
        <div className="button-grid">
          <button className="primary" onClick={startCamera} disabled={browserCameraActive}><Play size={16}/>Start Camera</button>
          <button onClick={stopCamera} disabled={!browserCameraActive}><Pause size={16}/>Stop Camera</button>
          <button onClick={capturePhoto} disabled={!browserCameraActive}><Aperture size={16}/>Capture Photo</button>
          <button className={recording ? 'danger' : ''} onClick={toggleRecording} disabled={!browserCameraActive || recording && false}>
            {recording ? <CircleStop size={16}/> : <Video size={16}/>} {recording ? 'Stop Recording' : 'Start Recording'}
          </button>
          {recording && <button onClick={toggleRecordingPause}>{recordingPaused ? 'Resume Recording' : 'Pause Recording'}</button>}
          <button className={detectionEnabled ? 'danger' : 'primary'} onClick={detectionEnabled ? stopDetection : startDetection} disabled={!browserCameraActive}>
            <Aperture size={16}/>{detectionEnabled ? 'Stop Detection' : 'Start Detection'}
          </button>
        </div>
        <div className="camera-status"><span>Status</span><b>{cameraStatus}</b></div>
        {recording && <div className="detection-status"><span>Recording</span><b>{recordingPaused ? 'PAUSED' : 'RECORDING'} · {Math.floor(recordingElapsed / 60)}:{String(recordingElapsed % 60).padStart(2, '0')}</b></div>}
        <div className="detection-status"><span>AI Detection</span><b>{detectionEnabled ? 'RUNNING — YOLO11n' : 'STOPPED'}</b></div>
        {detectionTimestamp && <div className="detection-status"><span>Last detection update</span><b>{detectionTimestamp}</b></div>}
        <label className="threshold-inline">Detection confidence <b>{confidenceThreshold}%</b><input type="range" min="10" max="95" value={confidenceThreshold} onChange={e => setConfidenceThreshold(Number(e.target.value))}/></label>
        <button className="mute-button" onClick={() => setMuted(value => !value)}>{muted ? 'Unmute Alerts' : 'Mute Alerts'}</button>
        {detectionError && <div className="error-banner"><AlertTriangle size={16}/>{detectionError}</div>}
        <div className="detection-list">
          {detections.length ? detections.map((detection, index) => (
            <div className="detection-row" key={`${detection.name}-${index}`}>
              <span>{detection.name}</span><b>{detection.confidence.toFixed(1)}%</b>
            </div>
          )) : detectionEnabled ? <div className="empty-detection">No objects detected in the current frame</div> : null}
        </div>
      </div>
    </div>
  )

  const robotControl = () => {
    const holdProps = (command: string, label: string) => ({
      onPointerDown: () => sendRobotCommand(command, label),
      onPointerUp: () => stopRobot(),
      onPointerLeave: () => stopRobot(),
    })

    const obstacleLabel = distance === null
      ? 'SENSOR UNAVAILABLE'
      : distance < 20
        ? 'DANGER'
        : distance < 40
          ? 'WARNING'
          : 'CLEAR'
    const obstacleTone = distance === null ? 'danger' : distance < 20 ? 'danger' : distance < 40 ? 'warning' : 'clear'

    return (
      <div className="robot-control-split">
        <div className="robot-control-left">
          <div className="card robot-camera-panel">
            <div className="robot-panel-head">
              <div><span className="robot-panel-kicker">ROBOT-MOUNTED PHONE CAMERA</span><b className={cameraConnection === 'CONNECTED' ? 'green-text' : 'red-text'}>{cameraConnection}</b></div>
              {browserCameraActive && <button className="panel-icon-button" onClick={() => videoRef.current?.requestFullscreen()} aria-label="Expand camera fullscreen"><Maximize2 size={16}/></button>}
            </div>
            <div className="robot-camera-feed">
              {browserCameraActive ? (
                <>
                  {previewLoading && <div className="camera-loading">Loading phone camera feed...</div>}
                  <img
                    ref={videoRef}
                    className="live-video"
                    src={`${API}/api/phone-camera/stream`}
                    alt="Robot-mounted phone camera live view"
                    onLoad={() => setPreviewLoading(false)}
                    onError={() => setCameraError('Phone camera stream unavailable')}
                  />
                  {detectionEnabled && (
                    <svg className="detection-overlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-label="AI detected objects">
                      {detections.map((detection, index) => (
                        <g key={`${detection.name}-${index}`}>
                          <rect x={detection.box.x1} y={detection.box.y1} width={detection.box.x2-detection.box.x1} height={detection.box.y2-detection.box.y1} fill="none" stroke={detection.name === 'person' ? '#ff5c68' : '#20d2ec'} strokeWidth="0.004"/>
                          <text x={detection.box.x1} y={Math.max(0.02,detection.box.y1-0.01)} fill="#67e8f9" fontSize="0.018">{detection.name} {detection.confidence.toFixed(1)}%</text>
                        </g>
                      ))}
                    </svg>
                  )}
                </>
              ) : (
                <div className="camera-placeholder">
                  <Camera size={48}/>
                  <b>PHONE CAMERA OFFLINE</b>
                  <span>{phoneUrl ? 'Camera is not connected' : 'Configure the phone stream in Settings'}</span>
                  <button className="camera-reconnect-button" onClick={startCamera}><Play size={14}/> Connect / Reconnect</button>
                </div>
              )}
            </div>
            {cameraError && <div className="robot-inline-error"><AlertTriangle size={14}/>{cameraError}</div>}
            {browserCameraActive && <div className="camera-status-strip"><span>STREAM CONNECTED</span><button onClick={stopCamera}>Disconnect</button></div>}
          </div>

          <div className="card robot-navigation-panel">
            <div className="robot-panel-head">
              <div><span className="robot-panel-kicker">{mode === 'SIMULATION' ? 'SIMULATED NAVIGATION MAP' : 'ESTIMATED NAVIGATION MAP'}</span><b>{mode === 'SIMULATION' ? 'SIMULATED' : 'ESTIMATED POSITION'}</b></div>
              <button className="panel-icon-button" onClick={(event) => event.currentTarget.closest('.robot-navigation-panel')?.requestFullscreen()} aria-label="Expand map fullscreen"><Maximize2 size={16}/></button>
            </div>
            <div className="robot-map-grid">
              <div className="map-viewport" style={{ transform: `scale(${mapZoom})` }}>
                <svg className="path-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
                  {mapPath.length > 1 && <polyline points={mapPath.map(point => `${50 + point.x * 0.25},${50 - point.y * 0.25}`).join(' ')} fill="none" stroke="#20d2ec" strokeWidth="0.7" vectorEffect="non-scaling-stroke"/>}
                </svg>
                <div className="start-marker">START</div>
                <div className="two-wheel-robot" style={{ left: `${Math.max(4,Math.min(96,50+mapPose.xCm*0.25))}%`, top: `${Math.max(4,Math.min(96,50-mapPose.yCm*0.25))}%`, transform: `translate(-50%, -50%) rotate(${mapPose.heading}deg)` }} aria-label="Two-wheel differential-drive robot">
                  <span className="robot-wheel left"/>
                  <span className="robot-wheel right"/>
                  <span className="robot-chassis"/>
                  <span className="robot-heading"/>
                </div>
                {mode === 'SIMULATION' && <><div className="sim-obstacle" style={{left:'68%',top:'34%'}}/><div className="sim-obstacle" style={{left:'78%',top:'62%'}}/></>}
                {distance !== null && mode === 'REAL HARDWARE' && (() => {
                  const headingRad = (mapPose.heading*Math.PI)/180
                  const obstacleDistance = Math.min(45,Math.max(3,distance))
                  const x = mapPose.xCm + obstacleDistance*Math.cos(headingRad)
                  const y = mapPose.yCm + obstacleDistance*Math.sin(headingRad)
                  return <div className={`obstacle-marker ${obstacleDistance<20?'danger':''}`} style={{left:`${Math.max(4,Math.min(96,50+x*0.25))}%`,top:`${Math.max(4,Math.min(96,50-y*0.25))}%`}}>!</div>
                })()}
              </div>
            </div>
            <div className="robot-map-controls">
              {mode === 'SIMULATION' && <><button onClick={() => setSimRunning(true)}>Start</button><button onClick={() => setSimRunning(false)}>Pause</button><button onClick={() => setSimRunning(true)}>Resume</button></>}
              <button onClick={() => setMapZoom(z => Math.max(0.75,z-0.25))}>−</button>
              <button onClick={() => setMapZoom(z => Math.min(2.5,z+0.25))}>+</button>
              <button onClick={() => { setMapPose({xCm:0,yCm:0,heading:startingHeading,travelledCm:0}); setMapPath([]) }}><RotateCcw size={14}/> Reset</button>
              <button onClick={() => setMapPath([])}>Clear Path</button>
            </div>
          </div>
        </div>

        <div className="robot-control-right">
          <div className="card robot-drive-panel">
            <div className="robot-panel-head">
              <div><span className="robot-panel-kicker">TWO-WHEEL DIFFERENTIAL DRIVE</span><b>{movement}</b></div>
              <span className={`robot-mode-badge ${mode==='SIMULATION'?'simulated':''}`}>{mode}</span>
            </div>
            <div className="robot-dpad">
              <button className="robot-forward" {...holdProps('forward','FORWARD')}><ArrowUp/><span>FORWARD</span></button>
              <button className="robot-left" {...holdProps('left','LEFT')}><ArrowLeft/><span>LEFT</span></button>
              <button className="robot-stop" onClick={() => stopRobot()}><CircleStop/><span>STOP</span></button>
              <button className="robot-right" {...holdProps('right','RIGHT')}><ArrowRight/><span>RIGHT</span></button>
              <button className="robot-backward" {...holdProps('backward','BACKWARD')}><ArrowDown/><span>REVERSE</span></button>
            </div>
            <button className="robot-emergency" onClick={() => stopRobot(true)}><ShieldAlert/>EMERGENCY STOP</button>
            {mode === 'REAL HARDWARE' && !espConnected && <div className="robot-disconnect-warning">WAITING FOR ESP32 — MOVEMENT DISABLED</div>}
            {mode === 'SIMULATION' && <label className="robot-sim-speed">Simulation speed <b>{simSpeed}×</b><input type="range" min="1" max="3" step="1" value={simSpeed} onChange={e=>setSimSpeed(Number(e.target.value))}/></label>}
          </div>

          <div className="robot-live-grid">
            <div className="card robot-telemetry-card">
              <div className="robot-mini-head"><span>ROBOT CONNECTION</span><b className={espConnected?'green-text':'red-text'}>{espConnected?'CONNECTED':'DISCONNECTED'}</b></div>
              <div className="robot-movement-state"><span>Movement</span><b>{mode==='SIMULATION'?`${movement} · SIMULATED`:movement}</b></div>
            </div>
            <div className={`card robot-distance-card ${obstacleTone}`}>
              <div className="robot-mini-head"><span>FORWARD DISTANCE</span><b>HC-SR04</b></div>
              <div className="robot-distance-value">{distance===null?'—':distance.toFixed(1)} <small>{distance!==null?'cm':''}</small></div>
              <strong>{mode==='SIMULATION'?`${obstacleLabel} · SIMULATED`:obstacleLabel}</strong>
            </div>
            <div className="card robot-detection-card">
              <div className="robot-mini-head"><span>YOLO DETECTIONS</span><b>{detectionEnabled?'RUNNING':'STOPPED'}</b></div>
              {detections.length ? detections.slice(0,4).map((detection,index)=><div className="robot-detection-row" key={`${detection.name}-${index}`}><span>{detection.name}</span><b>{detection.confidence.toFixed(1)}%</b></div>) : <div className="robot-detection-empty">{detectionEnabled?'NO OBJECTS DETECTED':'DETECTION STOPPED'}</div>}
              {detectionTimestamp && <small>Updated {detectionTimestamp}</small>}
            </div>
            <div className="card robot-alert-card">
              <div className="robot-mini-head"><span>ALERT STATUS</span><b>{muted?'SOUND MUTED':'SOUND ENABLED'}</b></div>
              {detections.some(detection=>detection.name==='person') && <div className="robot-alert human">HUMAN DETECTED</div>}
              {detections.some(detection=>['cat','dog','bird','horse','sheep','cow','elephant','bear','zebra','giraffe'].includes(detection.name)) && <div className="robot-alert animal">ANIMAL DETECTED</div>}
              {distance!==null && distance<20 && <div className="robot-alert danger">DANGER — STOPPED</div>}
              {!detections.some(detection=>detection.name==='person') && !detections.some(detection=>['cat','dog','bird','horse','sheep','cow','elephant','bear','zebra','giraffe'].includes(detection.name)) && distance===null && <div className="robot-alert neutral">NO ACTIVE ALERT</div>}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const obstaclePage = () => (
    <div className="obstacle-layout">
      <div className="card distance-card"><span>Latest sensor reading</span>
        <div className="distance-value">{distance === null ? '—' : distance.toFixed(1)} <small>{distance !== null ? 'cm' : ''}</small></div>
        <strong className={`status-pill ${distance !== null && distance <= dangerDistance ? 'red' : distance !== null && distance <= warningDistance ? 'yellow' : 'green'}`}>
          {mode === 'SIMULATION' ? `${obstacleStatus} · SIMULATED` : obstacleStatus}
        </strong>
      </div>
      <div className="card chart-card"><div className="card-title">Distance history</div>
        {distanceHistory.length ? <ResponsiveContainer width="100%" height={230}><LineChart data={distanceHistory}>
          <XAxis dataKey="t" hide/><YAxis domain={[0, 180]} tick={{ fill:'#7f91ad', fontSize:12 }}/><Tooltip/>
          <Line type="monotone" dataKey="cm" stroke="#22d3ee" strokeWidth={2} dot={false}/>
        </LineChart></ResponsiveContainer> : <div className="empty-chart">Waiting for sensor readings</div>}
      </div>
      <div className="card threshold-card"><div className="card-title">Thresholds</div>
        <label><span>Warning threshold <b>20–40 cm</b></span></label>
        <label><span>Clear threshold <b>40 cm and above</b></span></label>
        <label><span>Danger threshold <b>Below 20 cm</b></span></label>
        <button className="mute-button" onClick={() => { setMuted(value => !value); setAudioEnabled(true) }}>{muted ? 'Enable Obstacle Audio' : 'Mute Obstacle Audio'}</button>
        <button className="mute-button" onClick={testAlertSound}>Test Obstacle Sound</button>
      </div>
    </div>
  )

  const hcsr04Telemetry = () => (
    <div className="obstacle-layout">
      <div className="card distance-card"><span>Actual HC-SR04 reading</span>
        <div className="distance-value">{distance === null ? '—' : distance.toFixed(1)} <small>{distance !== null ? 'cm' : ''}</small></div>
        <strong className={`status-pill ${distance !== null && distance < 20 ? 'red' : distance !== null && distance < 40 ? 'yellow' : 'green'}`}>{distance === null ? 'SENSOR UNAVAILABLE' : distance >= 40 ? 'CLEAR' : distance >= 20 ? 'WARNING' : 'DANGER'}{mode === 'SIMULATION' ? ' · SIMULATED' : ''}</strong>
      </div>
      <div className="card chart-card"><div className="card-title">Live sensor history</div>
        {distanceHistory.length ? <ResponsiveContainer width="100%" height={230}><LineChart data={distanceHistory}><XAxis dataKey="t" hide/><YAxis domain={[0,180]} tick={{fill:'#7f91ad',fontSize:12}}/><Tooltip/><Line type="monotone" dataKey="cm" stroke="#20d2ec" strokeWidth={2} dot={false}/></LineChart></ResponsiveContainer> : <div className="empty-chart">Waiting for sensor readings</div>}
      </div>
      <div className="card threshold-card"><div className="card-title">Sensor status</div><div className="detection-status"><span>Connection</span><b>{espConnected ? 'CONNECTED' : 'WAITING FOR SENSOR / HARDWARE'}</b></div><div className="detection-status"><span>Last update</span><b>{espConnected ? lastTelemetryUpdate : 'SENSOR UNAVAILABLE'}</b></div><div className="detection-status"><span>Safety rule</span><b>Below 20 cm: immediate stop</b></div></div>
    </div>
  )

  const aiDetection = () => (
    <div className="page-grid ai-grid">
      <div className="card ai-detection-card">
        <div className="card-title">AI Person & Object Detection</div>
        <div className="ai-status-row">
          <b>{detectionEnabled ? 'AI SERVICE RUNNING' : 'AI SERVICE STOPPED'}</b>
          <button className="primary" onClick={detectionEnabled ? stopDetection : startDetection}>{detectionEnabled ? 'Stop Detection' : 'Start Detection'}</button>
        </div>
        {detections.some(detection => detection.name === 'person') && <div className="human-alert">HUMAN DETECTED — POSSIBLE SURVIVOR</div>}
        <div className="detection-counts"><div><span>People</span><b>{detections.filter(detection => detection.name === 'person').length}</b></div><div><span>Animals</span><b>{detections.filter(detection => ['cat','dog','bird','horse','sheep','cow','elephant','bear','zebra','giraffe'].includes(detection.name)).length}</b></div><div><span>Objects</span><b>{detections.length}</b></div></div>
        {detectionError && <div className="error-banner"><AlertTriangle size={16}/>{detectionError}</div>}
        <label className="threshold-inline">Confidence threshold <b>{confidenceThreshold}%</b><input type="range" min="10" max="95" value={confidenceThreshold} onChange={e => setConfidenceThreshold(Number(e.target.value))}/></label>
        <div className="detection-list">
          {detections.length ? detections.map((detection, index) => (
            <div className="detection-row" key={`${detection.name}-${index}`}><span>{detection.name}</span><b>{detection.confidence.toFixed(1)}%</b><small>{detectionTimestamp || 'Waiting for update'}</small></div>
          )) : <div className="empty-detection">{detectionEnabled ? 'No objects detected in the latest phone-camera frame' : 'Start detection to receive phone-camera results'}</div>}
        </div>
      </div>
      <div className="card ai-service-card">
        <div className="card-title">Camera & Model Status</div>
        <div className="telemetry-grid">
          <div><span>Camera</span><b>{cameraConnection}</b></div>
          <div><span>Stream URL</span><b>{phoneUrl || 'NOT CONFIGURED'}</b></div>
          <div><span>Model</span><b>YOLO11n</b></div>
          <div><span>Latest update</span><b>{detectionTimestamp || 'WAITING FOR DETECTION'}</b></div>
        </div>
      </div>
    </div>
  )

  const animalDetection = () => (
    <div className="card history-card">
      <div className="card-title">Animal Detection</div>
      <div className="alert-controls">
        <button onClick={() => setMuted(value => !value)}>{muted ? 'Enable Alert Sound' : 'Mute Alert Sound'}</button>
        <button onClick={testAlertSound}>Test Animal Alert Sound</button>
        <label>Cooldown <b>{detectionCooldown}s</b><input type="range" min="10" max="120" step="5" value={detectionCooldown} onChange={e => setDetectionCooldown(Number(e.target.value))}/></label>
      </div>
      {animalAlerts.length ? animalAlerts.map(alert => <div className={`history-row human-alert-row ${alert.acknowledged ? 'acknowledged' : ''}`} key={alert.id}>
        <time>{alert.time}</time><span className="category animal">{alert.name.toUpperCase()} DETECTED</span><b>{alert.confidence.toFixed(1)}% confidence</b>
        <button onClick={() => setAnimalAlerts(alerts => alerts.map(item => item.id === alert.id ? { ...item, acknowledged: true } : item))}>{alert.acknowledged ? 'Acknowledged' : 'Acknowledge'}</button>
      </div>) : <div className="empty-chart">No supported animal detections</div>}
    </div>
  )

  const humanAlertPage = () => (
    <div className="card history-card">
      <div className="card-title">Human Detection Alert History</div>
      <div className="alert-controls"><button onClick={() => { setMuted(value => !value); setAudioEnabled(true) }}>{muted ? 'Enable Alert Sound' : 'Mute Alert Sound'}</button><button onClick={testAlertSound}>Test Human Alert Sound</button><label>Cooldown <b>{detectionCooldown}s</b><input type="range" min="10" max="120" step="5" value={detectionCooldown} onChange={e => setDetectionCooldown(Number(e.target.value))}/></label><label>Volume <b>{alertVolume}%</b><input type="range" min="0" max="100" value={alertVolume} onChange={e => setAlertVolume(Number(e.target.value))}/></label></div>
      {humanAlerts.length ? humanAlerts.map(alert => <div className={`history-row human-alert-row ${alert.acknowledged ? 'acknowledged' : ''}`} key={alert.id}>
        <time>{alert.time}</time><span className="category human">HUMAN DETECTED</span><b>{alert.confidence.toFixed(1)}% confidence</b>
        <button onClick={() => setHumanAlerts(alerts => alerts.map(item => item.id === alert.id ? { ...item, acknowledged: true } : item))}>{alert.acknowledged ? 'Acknowledged' : 'Acknowledge'}</button>
      </div>) : <div className="empty-chart">No human detection alerts</div>}
    </div>
  )

  const hardwareConnection = () => (
    <div className="settings-grid">
      <div className="card settings-card">
        <div className="card-title">ESP32 Hardware Connection</div>
        <label>ESP32 address<input value={espIp} onChange={e => setEspIp(e.target.value)} placeholder="192.168.4.1"/></label>
        <div className="connection-status">{espConnected ? <Wifi/> : <WifiOff/>}<div><span>Hardware connection</span><b>{espConnected ? 'CONNECTED' : 'WAITING FOR HARDWARE'}</b></div></div>
        <div className="button-grid"><button className="primary" onClick={async () => { const d = await fetch(`${API}/api/esp32/status?ip=${encodeURIComponent(espIp)}`).then(r=>r.json()).catch(()=>({connected:false})); setEspConnected(d.connected); logEvent(d.connected?'ESP32 connected':'ESP32 disconnected','ESP32') }}>Connect / Test</button><button onClick={() => { setEspConnected(false); setMovement('STOPPED'); logEvent('ESP32 disconnected','ESP32') }}>Disconnect</button></div>
      </div>
      <div className="card settings-card">
        <div className="card-title">Hardware Telemetry</div>
        <div className="telemetry-grid">
          <div><span>Motor control</span><b>{espConnected ? 'AVAILABLE' : 'WAITING FOR HARDWARE'}</b></div>
          <div><span>Left PWM</span><b>{espConnected ? leftPwm : 'UNAVAILABLE'}</b></div>
          <div><span>Right PWM</span><b>{espConnected ? rightPwm : 'UNAVAILABLE'}</b></div>
          <div><span>HC-SR04 distance</span><b>{espConnected && distance !== null ? `${distance.toFixed(1)} cm` : 'SENSOR UNAVAILABLE'}</b></div>
        </div>
        <div className="api-note"><b>Safety</b><p>The ESP32 firmware independently stops motors below 20 cm and on communication timeout. The dashboard sends a secondary emergency stop when connected.</p></div>
      </div>
    </div>
  )

  const adaptive = () => (
    <div className="adaptive-layout">
      <div className="card mechanism-card"><div className="card-title">Side Panel Visualization</div>
        <div className={`mechanism ${panelCommand.includes('EXPAND') ? 'expanded' : panelCommand.includes('CONTRACT') ? 'contracted' : ''}`}>
          <div className="panel panel-left"/><div className="chassis"><Gauge/><span>CENTRAL CHASSIS</span></div><div className="panel panel-right"/>
        </div>
      </div>
      <div className="card mechanism-controls"><div className="card-title">Servo Command</div>
        <div className="mechanism-buttons"><button className="primary" onClick={() => sendPanelCommand('expand')}>EXPAND</button><button onClick={() => sendPanelCommand('contract')}>CONTRACT</button><button onClick={() => sendPanelCommand('stop')}>STOP MECHANISM</button></div>
        <div className="command-status"><span>Sent command</span><b>{panelCommand}{mode === 'SIMULATION' ? ' · SIMULATED' : ''}</b><small>Physical panel position requires position feedback sensors.</small></div>
      </div>
    </div>
  )

  const mapping = () => (
    <div className="mapping-layout">
      <div className="card map-card">
        <div className="map-toolbar">
          <div>
            <b>{mode === 'SIMULATION' ? 'SIMULATED ROBOT POSITION' : 'ESTIMATED POSITION'}</b>
            <small>{mode === 'SIMULATION' ? 'Simulation only — not real localization or SLAM' : 'Estimated from motor commands and elapsed time · not exact localization'}</small>
          </div>
          <div>
            {mode === 'SIMULATION' && <>
              <button onClick={() => setSimRunning(true)}>Start</button>
              <button onClick={() => setSimRunning(false)}>Pause</button>
              <button onClick={() => setSimRunning(true)}>Resume</button>
            </>}
            <button onClick={() => setMapZoom(z => Math.max(0.75, z - 0.25))}>-</button>
            <button onClick={() => setMapZoom(z => Math.min(2.5, z + 0.25))}>+</button>
            <button onClick={() => {
              setMapPose({ xCm: 0, yCm: 0, heading: startingHeading, travelledCm: 0 })
              setMapPath([])
            }}><RotateCcw size={15}/>Reset position</button>
            <button onClick={() => setMapPath([])}>Clear path</button>
          </div>
        </div>
        <div className="map-grid">
          <div className="map-viewport" style={{ transform: `scale(${mapZoom})` }}>
            <svg className="path-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
              {mapPath.length > 1 && <polyline
                points={mapPath.map(point => `${50 + point.x * 0.25},${50 - point.y * 0.25}`).join(' ')}
                fill="none"
                stroke="#20d2ec"
                strokeWidth="0.7"
                vectorEffect="non-scaling-stroke"
              />}
            </svg>
            <div className="start-marker">START</div>
            <div
              className="robot-marker"
              style={{
                left: `${Math.max(3, Math.min(97, 50 + mapPose.xCm * 0.25))}%`,
                top: `${Math.max(3, Math.min(97, 50 - mapPose.yCm * 0.25))}%`,
                transform: `translate(-50%, -50%) rotate(${mapPose.heading}deg)`,
              }}
            >
              <ChevronRight size={26}/>
            </div>
            {mode === 'SIMULATION' && <>
              <div className="sim-obstacle" style={{left:'68%',top:'35%'}}/>
              <div className="sim-obstacle" style={{left:'78%',top:'58%'}}/>
            </>}
            {distance !== null && (() => {
              const obstacleDistance = Math.min(45, Math.max(3, distance))
              const headingRad = (mapPose.heading * Math.PI) / 180
              const obstacleX = mapPose.xCm + obstacleDistance * Math.cos(headingRad)
              const obstacleY = mapPose.yCm + obstacleDistance * Math.sin(headingRad)
              return <div
                className={`obstacle-marker ${obstacleDistance <= dangerDistance ? 'danger' : ''}`}
                style={{
                  left: `${Math.max(3, Math.min(97, 50 + obstacleX * 0.25))}%`,
                  top: `${Math.max(3, Math.min(97, 50 - obstacleY * 0.25))}%`,
                }}
              >!</div>
            })()}
          </div>
        </div>
      </div>
      <div className="card telemetry-card">
        <div className="card-title">Live Telemetry</div>
        <div className="telemetry-grid">
          <div><span>Movement</span><b>{mode === 'SIMULATION' ? `${movement} · SIMULATED` : movement}</b></div>
          <div><span>Distance travelled</span><b>{mapPose.travelledCm.toFixed(1)} cm</b></div>
          <div><span>Estimated position</span><b>X {mapPose.xCm.toFixed(1)} cm · Y {mapPose.yCm.toFixed(1)} cm</b></div>
          <div><span>Heading</span><b>{mapPose.heading.toFixed(1)}°</b></div>
          <div><span>Ultrasonic</span><b>{distance === null ? 'SENSOR UNAVAILABLE' : `${distance.toFixed(1)} cm${mode === 'SIMULATION' ? ' · SIMULATED' : ''}`}</b></div>
          <div><span>Connection</span><b className={espConnected ? 'connected' : 'disconnected'}>{espConnected ? 'CONNECTED' : 'DISCONNECTED'}</b></div>
        </div>
        {mode === 'SIMULATION' && <div className="calibration-panel">
          <div className="card-title">Simulation Controls</div>
          <div className="simulation-dpad">
            <button onClick={() => { setSimRunning(true); setMovement('MOVING FORWARD') }}>Forward</button>
            <button onClick={() => { setSimRunning(true); setMovement('TURNING LEFT') }}>Left</button>
            <button onClick={() => setMovement('STOPPED')}>Stop</button>
            <button onClick={() => { setSimRunning(true); setMovement('TURNING RIGHT') }}>Right</button>
            <button onClick={() => { setSimRunning(true); setMovement('MOVING BACKWARD') }}>Backward</button>
          </div>
          <label>Simulation speed <b>{simSpeed}×</b><input type="range" min="1" max="3" step="1" value={simSpeed} onChange={e => setSimSpeed(Number(e.target.value))}/></label>
        </div>}
        <div className="calibration-panel">
          <div className="card-title">Movement Calibration</div>
          <label>Left motor max speed <b>{leftSpeed} cm/s</b><input type="range" min="5" max="80" value={leftSpeed} onChange={e => setLeftSpeed(Number(e.target.value))}/></label>
          <label>Right motor max speed <b>{rightSpeed} cm/s</b><input type="range" min="5" max="80" value={rightSpeed} onChange={e => setRightSpeed(Number(e.target.value))}/></label>
          <label>Wheelbase <b>{wheelbase} cm</b><input type="range" min="8" max="40" value={wheelbase} onChange={e => setWheelbase(Number(e.target.value))}/></label>
          <label>Starting heading <b>{startingHeading}°</b><input type="range" min="-180" max="180" value={startingHeading} onChange={e => setStartingHeading(Number(e.target.value))}/></label>
        </div>
      </div>
    </div>
  )

  const recordings = () => (
    <div className="library-grid">
      {library.length ? library.map(item => <div className="card library-card" key={item.name}>
        {item.kind === 'photo' ? <img src={`${API}${item.url}`} alt={item.name}/> : <video src={`${API}${item.url}`} controls/>}
        <div className="library-info"><div><b>{item.name}</b><small>{new Date(item.time * 1000).toLocaleString()}</small></div><div className="library-actions">
          <a href={`${API}${item.url}`} download><Download size={16}/></a>
          <button onClick={async () => { if (window.confirm(`Delete ${item.name}?`)) { await fetch(`${API}/api/library/delete`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name:item.name}) }); refreshLibrary() } }}><Trash2 size={16}/></button>
        </div></div>
      </div>) : <div className="card empty-library"><Image size={40}/><b>No recordings or photos yet</b><span>Capture media from Live Camera.</span></div>}
    </div>
  )

  const missionHistory = () => (
    <div className="card history-card"><div className="card-title">Mission and Alert History <button className="clear-history" onClick={() => { if (window.confirm('Clear all mission history?')) setEvents([]) }}>Clear History</button></div>{events.map(e => <div className="history-row" key={e.id}><time>{e.time}</time><span className={`category ${e.category.toLowerCase()}`}>{e.category}</span><b>{e.text}</b></div>)}{events.length===0 && <div className="empty-chart">No mission or alert events</div>}</div>
  )

  const judgesDemonstration = () => (
    <div className="judges-layout">
      <div className="judges-top">
        <div className="card judges-camera">
          <div className="judges-panel-head"><span>ROBOT-MOUNTED PHONE CAMERA — LIVE VIEW</span><b className={browserCameraActive ? 'camera-live' : ''}>{browserCameraActive ? 'LIVE' : 'OFFLINE'}</b></div>
          <div className="judges-video">
            {browserCameraActive ? <>
              <img ref={videoRef} className="live-video" src={`${API}/api/phone-camera/stream`} alt="Robot-mounted phone camera live view"/>
              {detectionEnabled && <svg className="detection-overlay" viewBox="0 0 1 1" preserveAspectRatio="none">
                {detections.map((detection, index) => (
                  <g key={`${detection.name}-${index}`}>
                    <rect x={detection.box.x1} y={detection.box.y1} width={detection.box.x2-detection.box.x1} height={detection.box.y2-detection.box.y1} fill="none" stroke={detection.name === 'person' ? '#ff5c68' : '#20d2ec'} strokeWidth="0.004"/>
                    <text x={detection.box.x1} y={Math.max(0.02,detection.box.y1-0.01)} fill="#67e8f9" fontSize="0.018">{detection.name} {detection.confidence.toFixed(1)}%</text>
                  </g>
                ))}
              </svg>}
            </> :
              <div className="camera-placeholder"><Camera size={48}/><b>Phone camera is stopped</b><span>Configure the robot-mounted phone stream</span></div>}
          </div>
          <div className="judges-camera-actions">
            <button className="primary" onClick={startCamera} disabled={browserCameraActive}><Play size={14}/>Start Camera</button>
            <button onClick={stopCamera} disabled={!browserCameraActive}><Pause size={14}/>Stop Camera</button>
            <button onClick={capturePhoto} disabled={!browserCameraActive}><Aperture size={14}/>Capture Photo</button>
            <button onClick={toggleRecording} disabled={!browserCameraActive}>{recording ? <CircleStop size={14}/> : <Video size={14}/>} {recording ? 'Stop Recording' : 'Record Video'}</button>
            {recording && <button onClick={toggleRecordingPause}>{recordingPaused ? 'Resume' : 'Pause'}</button>}
            <button onClick={detectionEnabled ? stopDetection : startDetection} disabled={!browserCameraActive}>{detectionEnabled ? 'Stop Detection' : 'Start Detection'}</button>
            {browserCameraActive && <button onClick={() => videoRef.current?.requestFullscreen()}><Maximize2 size={14}/>Fullscreen</button>}
          </div>
          {cameraError && <div className="error-banner"><AlertTriangle size={14}/>{cameraError}</div>}
        </div>

        <div className="card judges-map">
          <div className="judges-panel-head"><span>ESTIMATED ROBOT POSITION</span><b>ESTIMATED MAP</b></div>
          <div className="judges-map-grid">
            <div className="map-viewport" style={{ transform: `scale(${mapZoom})` }}>
              <svg className="path-layer" viewBox="0 0 100 100" preserveAspectRatio="none">
                {mapPath.length > 1 && <polyline points={mapPath.map(point => `${50 + point.x * 0.25},${50 - point.y * 0.25}`).join(' ')} fill="none" stroke="#20d2ec" strokeWidth="0.7" vectorEffect="non-scaling-stroke"/>}
              </svg>
              <div className="start-marker">START</div>
              <div className="robot-marker" style={{ left: `${Math.max(3, Math.min(97, 50 + mapPose.xCm * 0.25))}%`, top: `${Math.max(3, Math.min(97, 50 - mapPose.yCm * 0.25))}%`, transform: `translate(-50%, -50%) rotate(${mapPose.heading}deg)` }}><ChevronRight size={26}/></div>
              {distance !== null && (() => {
                const obstacleDistance = Math.min(45, Math.max(3, distance))
                const headingRad = (mapPose.heading * Math.PI) / 180
                const x = mapPose.xCm + obstacleDistance * Math.cos(headingRad)
                const y = mapPose.yCm + obstacleDistance * Math.sin(headingRad)
                return <div className={`obstacle-marker ${obstacleDistance <= dangerDistance ? 'danger' : ''}`} style={{ left: `${Math.max(3, Math.min(97, 50 + x * 0.25))}%`, top: `${Math.max(3, Math.min(97, 50 - y * 0.25))}%` }}>!</div>
              })()}
            </div>
          </div>
          <div className="judges-map-actions">
            <button onClick={() => setMapZoom(z => Math.max(0.75, z - 0.25))}>Zoom −</button>
            <button onClick={() => setMapZoom(z => Math.min(2.5, z + 0.25))}>Zoom +</button>
            <button onClick={() => { setMapPose({ xCm: 0, yCm: 0, heading: startingHeading, travelledCm: 0 }); setMapPath([]) }}><RotateCcw size={14}/>Reset Map</button>
            <button onClick={() => setMapPath([])}>Clear Path</button>
          </div>
        </div>
      </div>

      <div className="judges-bottom">
        <div className={`card judges-obstacle ${distance !== null && distance <= dangerDistance ? 'danger' : distance !== null && distance <= warningDistance ? 'warning' : ''}`}>
          <span>ULTRASONIC DISTANCE</span>
          <b>{distance === null ? 'SENSOR UNAVAILABLE' : `${distance.toFixed(1)} cm${mode === 'SIMULATION' ? ' · SIMULATED' : ''}`}</b>
          <strong>{mode === 'SIMULATION' ? `${obstacleStatus} · SIMULATED` : obstacleStatus}</strong>
          {detections.some(detection => detection.name === 'person') && <div className="human-alert">HUMAN DETECTED</div>}
          {detectionEnabled && <div className="judges-ai-association">
            {detections.length ? detections.map((detection, index) => {
              const centerX = (detection.box.x1 + detection.box.x2) / 2
              const possibleForwardMatch = detection.confidence >= 70 && centerX >= 0.42 && centerX <= 0.58
              return <small key={`${detection.name}-${index}`}>
                {detection.name} {detection.confidence.toFixed(1)}% — {possibleForwardMatch && distance !== null
                  ? 'Possible forward-sensor match — verify visually'
                  : 'Object separate — forward distance not confirmed'}
              </small>
            }) : <small>No objects detected</small>}
          </div>}
        </div>
        <div className="card judges-telemetry">
          <span>ROBOT TELEMETRY</span>
          <div><small>ESP32</small><b className={espConnected ? 'green-text' : 'red-text'}>{espConnected ? 'CONNECTED' : 'DISCONNECTED'}</b></div>
          <div><small>Movement</small><b>{mode === 'SIMULATION' ? `${movement} · SIMULATED` : movement}</b></div>
          <div><small>Motor PWM</small><b>L {leftPwm} · R {rightPwm}</b></div>
          <div><small>Last update</small><b>{mode === 'SIMULATION' ? 'SIMULATION DATA' : espConnected ? lastTelemetryUpdate : 'WAITING FOR ROBOT DATA'}</b></div>
        </div>
        <div className="card judges-controls">
          <span>ROBOT CONTROL</span>
          <div className="judges-dpad">
            <button onPointerDown={() => sendRobotCommand('forward', 'MOVING FORWARD')} onPointerUp={() => stopRobot()} onPointerLeave={() => stopRobot()}><ArrowUp size={16}/>FWD</button>
            <button onPointerDown={() => sendRobotCommand('left', 'TURNING LEFT')} onPointerUp={() => stopRobot()} onPointerLeave={() => stopRobot()}><ArrowLeft size={16}/>LEFT</button>
            <button onClick={() => stopRobot()}><CircleStop size={16}/>STOP</button>
            <button onPointerDown={() => sendRobotCommand('right', 'TURNING RIGHT')} onPointerUp={() => stopRobot()} onPointerLeave={() => stopRobot()}><ArrowRight size={16}/>RIGHT</button>
            <button onPointerDown={() => sendRobotCommand('backward', 'MOVING BACKWARD')} onPointerUp={() => stopRobot()} onPointerLeave={() => stopRobot()}><ArrowDown size={16}/>BACK</button>
          </div>
        </div>
        <div className="card judges-panels">
          <span>SLIDING PANELS</span>
          <b>{panelCommand}{mode === 'SIMULATION' ? ' · SIMULATED' : ''}</b>
          <div><button onClick={() => sendPanelCommand('expand')}>EXPAND</button><button onClick={() => sendPanelCommand('contract')}>CONTRACT</button><button onClick={() => sendPanelCommand('stop')}>STOP</button></div>
        </div>
      </div>
    </div>
  )

  const settings = () => (
    <div className="settings-grid">
      <div className="card settings-card"><div className="card-title">Robot-Mounted Phone Camera</div>
        <label>Phone camera stream URL<input value={phoneUrl} onChange={e => setPhoneUrl(e.target.value)} placeholder="http://192.168.1.50:8080/video"/></label>
        <div className="button-grid">
          <button className="primary" onClick={startCamera}>Connect / Test Camera</button>
          <button onClick={stopCamera}>Disconnect Camera</button>
          <button onClick={async () => { setCameraConnection('RECONNECTING'); const r = await fetch(`${API}/api/phone-camera/reconnect`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({url:phoneUrl}) }).then(x=>x.json()).catch(()=>({ok:false,error:'Camera service unavailable'})); setCameraConnection(r.ok?'CONNECTED':'DISCONNECTED'); if (!r.ok) setCameraError(r.error) }}>Reconnect Camera</button>
        </div>
        <div className="api-note"><b>Phone setup</b><p>Connect the phone and laptop to the same Wi-Fi network. In Android IP Webcam, start the server and enter its video stream URL here. Typical URLs are <code>/video</code>, <code>/shot.jpg</code>, or <code>:8080/video</code>. Do not use the laptop webcam.</p></div>
      </div>
      <div className="card settings-card"><div className="card-title">ESP32 Connection</div>
        <label>ESP32 access point IP<input value={espIp} onChange={e => setEspIp(e.target.value)} placeholder="192.168.4.1"/></label>
        <div className="connection-status">{espConnected ? <Wifi/> : <WifiOff/>}<div><span>Connection status</span><b>{espConnected ? 'CONNECTED' : 'DISCONNECTED'}</b></div></div>
        <div className="button-grid"><button className="primary" onClick={async () => { const d = await fetch(`${API}/api/esp32/status?ip=${encodeURIComponent(espIp)}`).then(r=>r.json()); setEspConnected(d.connected); logEvent(d.connected?'ESP32 connected':'ESP32 connection failed','ESP32') }}>Connect / Test</button><button onClick={() => { setEspConnected(false); logEvent('ESP32 disconnected','ESP32') }}>Disconnect</button></div>
        <div className="api-note"><b>ESP32 firmware template available</b><p>Flash <code>MORPHX_ESP32_Telemetry.ino</code>. API: <code>GET /status</code>, <code>POST /command</code>, and <code>POST /stop</code>. Update motor, ultrasonic, and servo pins for the physical wiring.</p></div>
      </div>
      <div className="card settings-card"><div className="card-title">Operating Mode</div>
        <div className="mode-options"><button className={mode === 'SIMULATION' ? 'selected' : ''} onClick={() => setMode('SIMULATION')}><Activity/><b>Simulation Mode</b><span>Demonstrate safely without hardware</span></button><button className={mode === 'REAL HARDWARE' ? 'selected' : ''} onClick={() => setMode('REAL HARDWARE')}><Radio/><b>Real Hardware Mode</b><span>Communicate with the ESP32</span></button></div>
      </div>
    </div>
  )

  const content: Record<Page, () => ReactNode> = {
    Overview: overview,
    'Live Robot Mapping': mapping,
    'AI Person Detection': aiDetection,
    'Human Detection Alerts': humanAlertPage,
    'Animal Detection': animalDetection,
    'Obstacle Monitoring': obstaclePage,
    'HC-SR04 Telemetry': hcsr04Telemetry,
    'Robot Controls': robotControl,
    'Hardware Connection': hardwareConnection,
    'Mission and Alert History': missionHistory,
    Settings: settings,
    'Live Camera': liveCamera,
    'Adaptive Mechanism': adaptive,
    Recordings: recordings,
    'Judges Demonstration': judgesDemonstration,
  }

  return (
    <div className="app-shell">
      <aside className="sidebar"><div className="brand"><div className="brand-mark"><Activity/></div><div><b>MORPH-X</b><span>ROBOTICS CENTER</span></div></div>
        <nav>{navItems.map(item => { const Icon = item.icon; return <button key={item.label} className={page === item.label ? 'active' : ''} onClick={() => setPage(item.label)}><Icon size={18}/><span>{item.label}</span>{page === item.label && <ChevronRight className="nav-chevron" size={15}/>}</button> })}</nav>
        <div className="sidebar-footer"><span className="mode-dot"/><div><b>{mode} MODE</b><small>{espConnected ? 'ESP32 linked' : 'Hardware disconnected'}</small></div></div>
      </aside>
      <main className="main"><header className="topbar"><div><span className="eyebrow">MORPH-X / CONTROL STATION</span><h1>{pageTitle[page]}</h1></div>
        <div className="top-status"><div><span>ROBOT</span><b className={espConnected ? 'connected' : 'disconnected'}>{espConnected ? 'CONNECTED' : 'DISCONNECTED'}</b></div><div><span>CAMERA</span><b className={cameraActive ? 'connected' : 'disconnected'}>{cameraStatus}</b></div><div><span>MODE</span><b>{mode}</b></div><button className="header-stop" onClick={() => stopRobot(true)}><ShieldAlert size={18}/><span>STOP</span></button></div>
      </header><div className="content">{content[page]()}</div></main>
      {emergency && <div className="emergency-overlay"><div><ShieldAlert/><b>EMERGENCY STOP ACTIVE</b><span>Robot movement is locked until reset.</span><button onClick={() => setEmergency(false)}>RESET EMERGENCY STOP</button></div></div>}
    </div>
  )
}

export default App
