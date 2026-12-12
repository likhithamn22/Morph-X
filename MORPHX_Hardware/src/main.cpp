#include <Arduino.h>

// L298N motor driver pins
const int IN1 = 26;
const int IN2 = 27;
const int ENA = 14;

const int IN3 = 25;
const int IN4 = 33;
const int ENB = 32;

void stopMotors() {
  digitalWrite(ENA, LOW);
  digitalWrite(ENB, LOW);

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);
}

void forwardTest() {
  digitalWrite(ENA, HIGH);
  digitalWrite(ENB, HIGH);

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);
}

void setup() {
  Serial.begin(115200);

  pinMode(ENA, OUTPUT);
  pinMode(ENB, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  Serial.println("MORPH-X MOTOR TEST START");

  delay(1000);

  Serial.println("FORWARD TEST");

  forwardTest();

  delay(700);

  stopMotors();

  Serial.println("MOTOR TEST FINISHED");
}

void loop() {
  // Motors remain stopped after the test.
}