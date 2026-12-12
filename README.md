# MORPH-X
### AI-Powered Disaster Exploration and Rescue-Assistance Robot

**MORPH-X** is a low-cost disaster exploration and rescue-assistance robot concept designed to support search and rescue operations in hazardous environments such as landslide-affected areas and disaster sites.

The project combines a two-wheel robotic platform, sensor-based obstacle awareness, camera-based monitoring, and a software dashboard to explore how robotics and AI can assist rescue teams.

## 1. Problem Statement

During disasters such as landslides and building collapses, rescue teams may face dangerous and difficult-to-access environments. Sending people directly into unstable areas can put their lives at risk.

MORPH-X explores a robotic approach to assist in preliminary exploration, obstacle awareness, and identifying possible survivors in hazardous locations.

## 2. Project Objectives

- Develop a compact, low-cost disaster exploration robot.
- Explore obstacle detection and distance measurement.
- Investigate AI-based identification of people and objects.
- Provide a dashboard for monitoring and robot-related information.
- Explore remote robot navigation and rescue assistance.

## 3. Hardware Components

| Component | Purpose |
|---|---|
| ESP32 | Main microcontroller |
| L298N Motor Driver | Controls the DC motors |
| 2 BO Geared DC Motors | Two-wheel movement |
| HC-SR04 Ultrasonic Sensor | Measures obstacle distance |
| 7.4V Rechargeable Battery | Power supply |
| 5V Buck Converter | Provides regulated power |
| Android Smartphone | Camera mounted on the robot |

The robot design uses a fixed central chassis with a two-wheel differential-drive arrangement.

## 4. Software Technologies

- **Frontend:** React
- **Build Tool:** Vite
- **Programming Languages:** JavaScript, Python, C++
- **Embedded Development:** ESP32 firmware using Arduino/PlatformIO-compatible code
- **Computer Vision:** YOLO-based object and person detection concept
- **Camera:** IP Webcam application on an Android smartphone

## 5. System Architecture

The proposed system consists of three major parts:

1. **Robotic Platform:** ESP32-based control architecture, motor driver, DC motors, and ultrasonic sensor.
2. **Camera and Detection:** Smartphone camera for visual monitoring, with YOLO-based detection as the intended computer-vision approach.
3. **Monitoring Dashboard:** React-based interface designed to display robot information, camera-related monitoring, alerts, and navigation-related information.

## 6. Dashboard

The MORPH-X dashboard is developed using React and Vite.

Its intended capabilities include:

- Robot monitoring interface.
- Navigation and movement controls.
- Obstacle-distance monitoring.
- Person and object detection alerts.
- Camera monitoring.
- Mapping and navigation visualization.

Some features are prototype or planned functionality and should not be interpreted as verified real-time hardware capabilities.

## 7. Working Principle

1. The robot is designed to move using a two-wheel differential-drive mechanism.
2. The HC-SR04 ultrasonic sensor is intended to measure the distance to nearby obstacles.
3. The smartphone camera provides a visual feed for monitoring the surroundings.
4. YOLO-based computer vision is intended to identify people and objects from camera frames.
5. The dashboard provides a central interface for monitoring and displaying relevant information.

## 8. Development Status and Limitations

MORPH-X was developed as a hackathon prototype.

- The React/Vite dashboard source code is included in this repository.
- The ESP32 firmware source code is included in the `morphx_hardware` folder.
- The hardware design and software architecture were developed during the project.
- Physical hardware integration and complete robot operation were not successfully demonstrated during the hackathon.
- Real-time sensor communication, motor operation, and end-to-end AI detection should therefore be considered unverified.

This repository documents the implementation, prototype work, and intended system architecture rather than claiming a fully operational rescue robot.

## 9. Future Enhancements

- Complete ESP32 and motor-driver integration.
- Establish reliable real-time sensor communication with the dashboard.
- Integrate and validate YOLO-based person and object detection.
- Implement reliable real-time alerts.
- Improve robot navigation and mapping.
- Test the complete system in a controlled disaster-simulation environment.

## 10. Repository Structure

```text
morph-x-dashboard/
│
├── src/                  # React dashboard source
├── public/               # Static assets
├── morphx_hardware/
│   └── src/
│       └── main.cpp      # ESP32 firmware source
├── package.json          # Project dependencies
├── vite.config.js        # Vite configuration
└── README.md             # Project documentation
```

*Note: The repository structure may contain additional files and folders.*

## 11. Conclusion

MORPH-X explores the use of affordable robotics, computer vision, and remote monitoring for disaster exploration and rescue assistance.

The project represents an initial prototype and a foundation for further development toward a reliable disaster-response robotic system.

**Project:** MORPH-X  
**Event:** Hack Kshetra 3.0  
**Institution:** Vidyavardhaka College of Engineering
