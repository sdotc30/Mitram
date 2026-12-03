// test-astro-client.js
const io = require("socket.io-client");
const readline = require("readline");

// Connect to your Mitram backend
const socket = io("http://localhost:5000", {
  transports: ["websocket", "polling"],
});

// Target consultation room (matches the active astrologer/session ID)
const ROOM_ID = "consultation_room_1";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

console.log("==================================================");
console.log("   MITRAM ASTROLOGER TEST CONSOLE (TERMINAL)      ");
console.log("==================================================");

socket.on("connect", () => {
  console.log(`[CONNECTED] Astrologer connected as socket ID: ${socket.id}`);

  // Join the consultation room
  socket.emit("join_session", {
    roomId: ROOM_ID,
    user: {
      id: 1,
      name: "Dr. Ananya Shastri",
      role: "astrologer",
    },
  });

  console.log(`[ROOM JOINED] Joined room: ${ROOM_ID}`);
  console.log(
    "Ready for messages. Type in terminal and press Enter to reply.\n",
  );
});

// Listen for incoming messages sent from the User React app
socket.on("receive_message", (data) => {
  // Ignore messages sent by this test client itself
  if (data.senderRole === "astrologer") return;

  console.log(`\n📩 [USER SAYS] (${data.timestamp}):`);
  console.log(`   "${data.messageText}"\n`);
  process.stdout.write("Reply as Astrologer > ");
});

// Handle session ending
socket.on("session_ended", () => {
  console.log("\n🛑 [ALERT] The user has ended the consultation session.");
});

socket.on("disconnect", (reason) => {
  console.log(`\n[DISCONNECTED] Disconnected from server: ${reason}`);
});

// Read line-by-line terminal input and send as astrologer
rl.on("line", (line) => {
  const text = line.trim();
  if (!text) {
    process.stdout.write("Reply as Astrologer > ");
    return;
  }

  socket.emit("send_message", {
    roomId: ROOM_ID,
    senderId: 1,
    senderName: "Dr. Ananya Shastri",
    senderRole: "astrologer",
    messageText: text,
  });

  console.log(`   ↳ [SENT TO USER] "${text}"`);
  process.stdout.write("Reply as Astrologer > ");
});
