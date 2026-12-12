# MORPH-X Robotics Command Center

## Windows quick start

From the MORPH-X project folder:

```powershell
python -m pip install -r requirements.txt
python camera_server.py
```

In a second terminal:

```powershell
cd morph-x-dashboard
npm install
npm run dev
```

Open the Vite address printed by npm (normally `http://localhost:5173`).

## MORPH-X dashboard sections

Use Overview, Live Robot Mapping, AI Person Detection, Human Detection Alerts, Obstacle Monitoring, Robot Controls, Hardware Connection, Mission and Alert History, and Settings.

The phone camera is not displayed inside the dashboard. Configure its local stream in Settings and use AI Person Detection for model results.

## Camera

The robot camera is now a smartphone stream mounted on the robot. In Settings, enter an Android IP Webcam stream URL such as `http://192.168.1.50:8080/video`. Phone and laptop must be on the same Wi-Fi network.

The dashboard opens the stream through `camera_server.py` using `/api/phone-camera/start` and displays `/api/phone-camera/stream`. The laptop built-in webcam is not used as the robot camera.

## ESP32

No project Arduino sketch was found. Real hardware integration is pending until an ESP32 sketch is available. The proposed API contract is:

- `GET /status` - returns JSON with `distance_cm`
- `POST /command` - receives `{"command":"forward"|"backward"|"left"|"right"|"stop"|"panel_expand"|"panel_contract"|"panel_stop"}`
- `POST /stop` - emergency stop

Configure the ESP32 access-point address in Settings. Until the sketch is available, use Simulation Mode for demonstrations.

## Live robot mapping telemetry

Flash `MORPHX_ESP32_Telemetry.ino` to the ESP32 and update the placeholder motor and sensor pins for the installed wiring.

The ESP32 creates the `MORPH-X` access point. Connect the laptop to this Wi-Fi network, then set the ESP32 address in dashboard Settings to `192.168.4.1`.

The dashboard polls `GET /status` and accepts:

- `direction`: `FORWARD`, `BACKWARD`, `LEFT`, `RIGHT`, or `STOP`
- `leftPwm` and `rightPwm`: signed wheel PWM values from `-255` to `255`
- `distanceCm`: valid forward HC-SR04 distance in centimetres
- `timestamp`: ESP32 millisecond timestamp

Movement commands use `POST /command` with a JSON `{"command":"forward"}` body. `POST /stop` is used for emergency stop.

The map estimates position using the displayed wheel-speed calibration and wheelbase. It is not encoder or GPS localization and must be reset after a real robot is lifted or moved.

## YOLO object detection

The AI Person Detection page receives results from frames read from the configured robot-mounted phone stream. Frames are sent locally to YOLO11n; no laptop webcam and no duplicate phone capture process are used.

Install or verify the AI packages in the project environment:

```powershell
python -m pip install -r requirements.txt
python camera_server.py
```

Click **Start Detection** to load YOLO11n. Detection boxes and confidence values are real model results. If the model file cannot be downloaded or loaded, the dashboard displays the model-loading error.

The ultrasonic distance is never inferred from webcam image size or automatically assigned to an arbitrary detection. With one high-confidence object near the central forward sensing region, the UI shows a possible association that must still be verified visually. Otherwise it explicitly shows that the object and forward sensor distance are separate.
