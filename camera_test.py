import cv2

camera = cv2.VideoCapture(0, cv2.CAP_DSHOW)

if not camera.isOpened():
    print("Camera not found! Check camera permissions.")
    exit()

print("MORPH-X camera connected!")

while True:
    success, frame = camera.read()

    if not success:
        print("Unable to capture video.")
        break

    cv2.imshow("MORPH-X Live Camera", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

camera.release()
cv2.destroyAllWindows()