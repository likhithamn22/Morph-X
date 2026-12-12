#include <WiFi.h>
#include <WebServer.h>
#include <ESP32Servo.h>

WebServer server(80);

const char* AP_SSID = "MORPH-X";
const char* AP_PASSWORD = "morphx123";

const int TRIG_PIN = 5;
const int ECHO_PIN = 18;
const int LEFT_FORWARD_PIN = 25;
const int LEFT_BACKWARD_PIN = 26;
const int RIGHT_FORWARD_PIN = 27;
const int RIGHT_BACKWARD_PIN = 14;
const int SERVO_PIN = 13;

Servo panelServo;
int leftPwm = 0;
int rightPwm = 0;
String direction = "STOP";
unsigned long echoStartUs = 0;
unsigned long echoTimeoutUs = 0;
bool echoWaiting = false;
float lastDistanceCm = -1;
unsigned long lastEchoStartMs = 0;
unsigned long lastCommandMs = 0;
bool dangerLatched = false;
const float DANGER_ENTER_CM = 20.0;
const float DANGER_CLEAR_CM = 24.0;

void motorStop() {
  leftPwm = 0;
  rightPwm = 0;
  direction = "STOP";
  analogWrite(LEFT_FORWARD_PIN, 0);
  analogWrite(LEFT_BACKWARD_PIN, 0);
  analogWrite(RIGHT_FORWARD_PIN, 0);
  analogWrite(RIGHT_BACKWARD_PIN, 0);
}

void setDifferential(int left, int right) {
  leftPwm = constrain(left, -255, 255);
  rightPwm = constrain(right, -255, 255);

  analogWrite(LEFT_FORWARD_PIN, leftPwm >= 0 ? leftPwm : 0);
  analogWrite(LEFT_BACKWARD_PIN, leftPwm < 0 ? -leftPwm : 0);
  analogWrite(RIGHT_FORWARD_PIN, rightPwm >= 0 ? rightPwm : 0);
  analogWrite(RIGHT_BACKWARD_PIN, rightPwm < 0 ? -rightPwm : 0);

  if (leftPwm == 0 && rightPwm == 0) direction = "STOP";
  else if (leftPwm > 0 && rightPwm > 0) direction = "FORWARD";
  else if (leftPwm < 0 && rightPwm < 0) direction = "BACKWARD";
  else if (leftPwm < rightPwm) direction = "LEFT";
  else direction = "RIGHT";
}

void startUltrasonicReading() {
  if (echoWaiting) return;
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  echoWaiting = true;
  echoStartUs = micros();
  echoTimeoutUs = echoStartUs + 30000;
  lastEchoStartMs = millis();
}

void updateUltrasonicReading() {
  if (!echoWaiting) {
    if (millis() - lastEchoStartMs >= 70) startUltrasonicReading();
    return;
  }

  if (digitalRead(ECHO_PIN) == HIGH && echoStartUs == 0) echoStartUs = micros();

  static bool echoWasHigh = false;
  bool echoHigh = digitalRead(ECHO_PIN) == HIGH;
  if (echoHigh && !echoWasHigh) echoStartUs = micros();
  if (!echoHigh && echoWasHigh) {
    unsigned long duration = micros() - echoStartUs;
    float distance = duration * 0.0343f / 2.0f;
    lastDistanceCm = distance >= 2.0f && distance <= 400.0f ? distance : -1;
    echoWaiting = false;
  }
  echoWasHigh = echoHigh;

  if ((long)(micros() - echoTimeoutUs) >= 0) {
    lastDistanceCm = -1;
    echoWaiting = false;
    echoWasHigh = false;
  }
}

void sendJsonCors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

void handleStatus() {
  float distance = lastDistanceCm;
  if (distance >= 0 && distance < DANGER_ENTER_CM) dangerLatched = true;
  if (distance < 0 || distance > DANGER_CLEAR_CM) dangerLatched = false;
  if (dangerLatched) motorStop();
  sendJsonCors();
  String json = "{";
  json += "\"type\":\"telemetry\",";
  json += "\"direction\":\"" + direction + "\",";
  json += "\"leftPwm\":" + String(leftPwm) + ",";
  json += "\"rightPwm\":" + String(rightPwm) + ",";
  json += "\"distanceCm\":" + (distance >= 0 ? String(distance, 1) : "null") + ",";
  json += "\"obstacleDetected\":" + String(distance >= 0 && distance <= 50 ? "true" : "false") + ",";
  json += "\"timestamp\":" + String(millis());
  json += "}";
  server.send(200, "application/json", json);
}

void handleCommand() {
  lastCommandMs = millis();
  if (!server.hasArg("plain")) {
    server.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  String body = server.arg("plain");
  body.toLowerCase();
  if (body.indexOf("forward") >= 0) setDifferential(150, 150);
  else if (body.indexOf("backward") >= 0) setDifferential(-150, -150);
  else if (body.indexOf("left") >= 0) setDifferential(-150, 150);
  else if (body.indexOf("right") >= 0) setDifferential(150, -150);
  else if (body.indexOf("panel_expand") >= 0) panelServo.write(140);
  else if (body.indexOf("panel_contract") >= 0) panelServo.write(40);
  else motorStop();
  sendJsonCors();
  server.send(200, "application/json", "{\"ok\":true}");
}

void handleOptions() {
  sendJsonCors();
  server.send(204);
}

void setup() {
  Serial.begin(115200);
  lastCommandMs = millis();
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LEFT_FORWARD_PIN, OUTPUT);
  pinMode(LEFT_BACKWARD_PIN, OUTPUT);
  pinMode(RIGHT_FORWARD_PIN, OUTPUT);
  pinMode(RIGHT_BACKWARD_PIN, OUTPUT);
  motorStop();
  panelServo.attach(SERVO_PIN);
  panelServo.write(90);

  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASSWORD);

  server.on("/status", HTTP_GET, handleStatus);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.on("/command", HTTP_POST, handleCommand);
  server.on("/api/command", HTTP_POST, handleCommand);
  server.on("/stop", HTTP_POST, []() {
    motorStop();
    sendJsonCors();
    server.send(200, "application/json", "{\"ok\":true}");
  });
  server.on("/api/stop", HTTP_POST, []() {
    motorStop();
    sendJsonCors();
    server.send(200, "application/json", "{\"ok\":true}");
  });
  server.onNotFound(handleStatus);
  server.begin();
}

void loop() {
  updateUltrasonicReading();
  if (millis() - lastCommandMs > 750) motorStop();
  if (lastDistanceCm >= 0 && lastDistanceCm < DANGER_ENTER_CM) dangerLatched = true;
  if (lastDistanceCm < 0 || lastDistanceCm > DANGER_CLEAR_CM) dangerLatched = false;
  if (dangerLatched) motorStop();
  server.handleClient();
}
