import threading
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin
import urllib.request
import json

import cv2
import numpy as np
from flask import Flask, Response, jsonify, request, send_from_directory, redirect
from flask_cors import CORS


app = Flask(__name__)
CORS(app)


@app.get("/")
def camera_service_home():
    return redirect("http://127.0.0.1:5173/", code=302)

ROOT = Path(__file__).resolve().parent
LIBRARY = ROOT / "media_library"
PHOTOS = LIBRARY / "photos"
VIDEOS = LIBRARY / "videos"
for directory in (PHOTOS, VIDEOS):
    directory.mkdir(parents=True, exist_ok=True)

lock = threading.Lock()
camera = None
camera_index = 0
camera_error = ""
record_writer = None
record_thread = None
recording = False
record_name = ""
recording_paused = False
phone_camera = None
phone_url = ""
phone_error = ""

detection_model = None
detection_enabled = False
detection_error = ""
detection_lock = threading.Lock()
latest_detections = []
latest_detection_time = None


def get_detection_model():
    global detection_model, detection_error
    if detection_model is not None:
        return detection_model
    try:
        from ultralytics import YOLO
        detection_model = YOLO("yolo11n.pt")
        detection_error = ""
        return detection_model
    except Exception as error:
        detection_error = f"AI model unavailable: {error}"
        return None


def enumerate_cameras():
    cameras = []
    for index in range(4):
        test_camera = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        if test_camera.isOpened():
            cameras.append({"index": index, "name": f"Laptop camera {index}"})
        test_camera.release()
    if not cameras:
        cameras = [{"index": 0, "name": "Camera 0 (not currently available)"}]
    return cameras


def open_camera(index):
    global camera, camera_index, camera_error
    with lock:
        if camera is not None:
            camera.release()
            camera = None
        selected = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        if not selected.isOpened():
            camera_error = "Camera unavailable. Close any app using the webcam or check Windows camera permissions."
            return False
        for _ in range(30):
            success, frame = selected.read()
            if success and frame is not None:
                break
            time.sleep(0.05)
        else:
            selected.release()
            camera_error = "Camera opened but no live frame was received. Close other webcam apps and try again."
            return False
        camera = selected
        camera_index = index
        camera_error = ""
        return True


def read_phone_frame():
    with lock:
        if phone_camera is None or not phone_camera.isOpened():
            return None
        success, frame = phone_camera.read()
    return frame if success else None


def open_phone_camera(url):
    global phone_camera, phone_url, phone_error
    with lock:
        if phone_camera is not None:
            phone_camera.release()
            phone_camera = None
    selected = cv2.VideoCapture(url)
    selected.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    if not selected.isOpened():
        phone_error = "Phone camera unavailable. Confirm the phone stream URL and local-network connection."
        return False
    frame = None
    for _ in range(30):
        success, candidate = selected.read()
        if success and candidate is not None:
            frame = candidate
            break
        time.sleep(0.05)
    if frame is None:
        selected.release()
        phone_error = "Phone camera connected but no live frames were received."
        return False
    phone_camera = selected
    phone_url = url
    phone_error = ""
    return True


@app.get("/api/cameras")
def cameras():
    return jsonify({"cameras": enumerate_cameras()})


@app.get("/api/camera/status")
def camera_status():
    with lock:
        active = camera is not None and camera.isOpened()
    return jsonify({"active": active, "index": camera_index, "error": camera_error})


@app.post("/api/phone-camera/start")
def phone_camera_start():
    data = request.get_json(silent=True) or {}
    url = str(data.get("url", "")).strip()
    if not url:
        return jsonify({"ok": False, "error": "Phone camera stream URL is required"}), 400
    if open_phone_camera(url):
        return jsonify({"ok": True, "url": url})
    return jsonify({"ok": False, "error": phone_error}), 409


@app.post("/api/phone-camera/stop")
def phone_camera_stop():
    global phone_camera, phone_url, phone_error
    with lock:
        if phone_camera is not None:
            phone_camera.release()
            phone_camera = None
    phone_url = ""
    phone_error = ""
    return jsonify({"ok": True})


@app.get("/api/phone-camera/status")
def phone_camera_status():
    with lock:
        active = phone_camera is not None and phone_camera.isOpened()
    return jsonify({"active": active, "url": phone_url, "error": phone_error})


@app.post("/api/phone-camera/reconnect")
def phone_camera_reconnect():
    if not phone_url:
        data = request.get_json(silent=True) or {}
        url = str(data.get("url", "")).strip()
    else:
        url = phone_url
    if not url:
        return jsonify({"ok": False, "error": "Phone camera stream URL is required"}), 400
    if open_phone_camera(url):
        return jsonify({"ok": True, "url": url})
    return jsonify({"ok": False, "error": phone_error}), 409


@app.get("/api/phone-camera/stream")
def phone_camera_stream():
    def generate():
        while True:
            frame = read_phone_frame()
            if frame is not None:
                success, encoded = cv2.imencode(".jpg", frame)
                if success:
                    yield (b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + encoded.tobytes() + b"\r\n")
            time.sleep(0.067)
    response = Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["X-Accel-Buffering"] = "no"
    return response


@app.post("/api/camera/start")
def camera_start():
    data = request.get_json(silent=True) or {}
    index = int(data.get("index", 0))
    if open_camera(index):
        return jsonify({"ok": True, "index": index})
    return jsonify({"ok": False, "error": camera_error}), 409


@app.post("/api/camera/stop")
def camera_stop():
    global camera, recording, record_writer
    with lock:
        if record_writer is not None:
            record_writer.release()
            record_writer = None
        if camera is not None:
            camera.release()
            camera = None
        recording = False
    return jsonify({"ok": True})


def jpeg_frame():
    with lock:
        if camera is None or not camera.isOpened():
            return None
        success, frame = camera.read()
    if not success:
        return None
    success, encoded = cv2.imencode(".jpg", frame)
    return encoded.tobytes() if success else None


@app.get("/api/camera/stream")
def camera_stream():
    def generate():
        while True:
            with lock:
                active = camera is not None and camera.isOpened()
            if not active:
                break
            frame = jpeg_frame()
            if frame is not None:
                yield (b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + frame + b"\r\n")
            time.sleep(0.05)
    response = Response(generate(), mimetype="multipart/x-mixed-replace; boundary=frame")
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["X-Accel-Buffering"] = "no"
    return response


@app.post("/api/camera/capture")
def capture_photo():
    frame = read_phone_frame() if phone_camera is not None else jpeg_frame()
    if frame is None:
        return jsonify({"ok": False, "error": "Camera frame unavailable"}), 409
    name = f"morphx_{datetime.now().strftime('%Y%m%d_%H%M%S')}.jpg"
    (PHOTOS / name).write_bytes(frame)
    return jsonify({"ok": True, "name": name, "url": f"/media/photos/{name}"})


def recording_loop():
    global recording, record_writer
    while recording:
        if recording_paused:
            time.sleep(0.05)
            continue
        frame = read_phone_frame()
        if frame is None:
            with lock:
                if camera is None or not camera.isOpened():
                    break
                success, frame = camera.read()
            if not success:
                time.sleep(0.05)
                continue
        with lock:
            if record_writer is not None:
                record_writer.write(frame)
        time.sleep(1 / 20)


@app.post("/api/camera/record/start")
def record_start():
    global recording, record_writer, record_name, recording_paused
    recording_paused = False
    frame = read_phone_frame()
    if frame is None:
        with lock:
            if camera is not None and camera.isOpened():
                success, frame = camera.read()
    if frame is None:
        return jsonify({"ok": False, "error": "Camera frame unavailable"}), 409
    record_name = f"morphx_{datetime.now().strftime('%Y%m%d_%H%M%S')}.mp4"
    height, width = frame.shape[:2]
    record_writer = cv2.VideoWriter(str(VIDEOS / record_name), cv2.VideoWriter_fourcc(*"mp4v"), 20, (width, height))
    if not record_writer.isOpened():
        record_writer = None
        return jsonify({"ok": False, "error": "Video recorder could not start"}), 500
    recording = True
    threading.Thread(target=recording_loop, daemon=True).start()
    return jsonify({"ok": True, "name": record_name})


@app.post("/api/camera/record/stop")
def record_stop():
    global recording, record_writer, recording_paused
    recording = False
    recording_paused = False
    time.sleep(0.15)
    with lock:
        if record_writer is not None:
            record_writer.release()
            record_writer = None
    return jsonify({"ok": True, "name": record_name})


@app.post("/api/camera/record/pause")
def record_pause():
    global recording_paused
    if not recording:
        return jsonify({"ok": False, "error": "Recording is not active"}), 409
    recording_paused = True
    return jsonify({"ok": True, "paused": True})


@app.post("/api/camera/record/resume")
def record_resume():
    global recording_paused
    if not recording:
        return jsonify({"ok": False, "error": "Recording is not active"}), 409
    recording_paused = False
    return jsonify({"ok": True, "paused": False})


@app.post("/api/detection/start")
def detection_start():
    global detection_enabled, detection_error
    model = get_detection_model()
    if model is None:
        return jsonify({"ok": False, "enabled": False, "error": detection_error}), 503
    detection_enabled = True
    return jsonify({"ok": True, "enabled": True, "model": "YOLO11n"})


@app.post("/api/detection/stop")
def detection_stop():
    global detection_enabled, latest_detections, latest_detection_time
    detection_enabled = False
    latest_detections = []
    latest_detection_time = None
    return jsonify({"ok": True, "enabled": False})


@app.get("/api/detection/status")
def detection_status():
    return jsonify({
        "enabled": detection_enabled,
        "model": "YOLO11n" if detection_model is not None else None,
        "error": detection_error,
        "detections": latest_detections,
        "timestamp": latest_detection_time,
    })


@app.post("/api/detection/frame")
def detection_frame():
    global latest_detections, latest_detection_time
    if not detection_enabled:
        return jsonify({"ok": True, "enabled": False, "detections": []})
    model = get_detection_model()
    if model is None:
        return jsonify({"ok": False, "enabled": True, "detections": [], "error": detection_error}), 503

    frame = read_phone_frame()
    if frame is None:
        encoded = request.get_data(cache=False)
        frame = cv2.imdecode(np.frombuffer(encoded, dtype=np.uint8), cv2.IMREAD_COLOR) if encoded else None
    if frame is None:
        return jsonify({"ok": False, "detections": [], "error": "Could not decode camera frame"}), 400

    try:
        confidence = min(0.95, max(0.10, float(request.args.get("confidence", "0.40"))))
    except ValueError:
        confidence = 0.40
    with detection_lock:
        results = model.predict(frame, conf=confidence, imgsz=640, verbose=False)

    detections = []
    height, width = frame.shape[:2]
    for result in results:
        for box in result.boxes:
            confidence = float(box.conf[0])
            class_id = int(box.cls[0])
            name = model.names.get(class_id, str(class_id))
            x1, y1, x2, y2 = [float(value) for value in box.xyxy[0].tolist()]
            detections.append({
                "name": name,
                "confidence": round(confidence * 100, 1),
                "box": {
                    "x1": x1 / width,
                    "y1": y1 / height,
                    "x2": x2 / width,
                    "y2": y2 / height,
                },
            })
    latest_detections = detections
    latest_detection_time = datetime.now().isoformat(timespec="seconds")
    return jsonify({"ok": True, "enabled": True, "detections": detections})


@app.get("/api/library")
def library():
    items = []
    for folder, kind, url_folder in ((PHOTOS, "photo", "photos"), (VIDEOS, "video", "videos")):
        for path in sorted(folder.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
            if path.is_file():
                items.append({"name": path.name, "kind": kind, "url": f"/media/{url_folder}/{path.name}", "time": path.stat().st_mtime})
    return jsonify({"items": items})


@app.post("/api/library/delete")
def delete_media():
    name = (request.get_json(silent=True) or {}).get("name", "")
    for folder in (PHOTOS, VIDEOS):
        path = folder / name
        if path.name == name and path.exists():
            path.unlink()
            return jsonify({"ok": True})
    return jsonify({"ok": False, "error": "File not found"}), 404


@app.get("/media/<folder>/<name>")
def media(folder, name):
    directory = PHOTOS if folder == "photos" else VIDEOS if folder == "videos" else None
    if directory is None:
        return jsonify({"error": "Invalid media folder"}), 404
    return send_from_directory(directory, name)


@app.get("/api/esp32/status")
def esp_status():
    ip = request.args.get("ip", "192.168.4.1")
    base = f"http://{ip.strip('/')}"
    last_error = None
    for endpoint in ("status", "api/status", "api/state"):
        try:
            with urllib.request.urlopen(urljoin(base + "/", endpoint), timeout=1.5) as response:
                data = json.loads(response.read().decode("utf-8"))
            distance = data.get("distanceCm", data.get("distance_cm"))
            if distance is None:
                distance = data.get("distance")
            if distance is not None:
                distance = float(distance)
            data["distanceCm"] = distance
            data["leftPwm"] = data.get("leftPwm", data.get("left_pwm", 0))
            data["rightPwm"] = data.get("rightPwm", data.get("right_pwm", 0))
            data["direction"] = str(data.get("direction", data.get("movement", "STOP"))).upper()
            return jsonify({"connected": True, "distance": distance, "data": data})
        except Exception as error:
            last_error = error
    return jsonify({"connected": False, "distance": None, "error": str(last_error)})


@app.post("/api/esp32/command")
def esp_command():
    data = request.get_json(silent=True) or {}
    ip = data.get("ip", "192.168.4.1")
    command = data.get("command", "")
    emergency = data.get("emergency", False)
    base = f"http://{ip.strip('/')}"
    endpoints = ("stop", "api/stop", "command", "api/command") if emergency or command == "stop" else ("command", "api/command", "control", "move")
    payload = json.dumps({"command": command}).encode("utf-8")
    last_error = None
    for endpoint in endpoints:
        req = urllib.request.Request(urljoin(base + "/", endpoint), data=payload, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=2) as response:
                return jsonify({"ok": True, "endpoint": endpoint, "response": response.read().decode("utf-8")})
        except Exception as error:
            last_error = error
    return jsonify({"ok": False, "error": str(last_error)}), 502


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, threaded=True)
