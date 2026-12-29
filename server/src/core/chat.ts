import { log } from "./log";
import * as universal from "../universal";
import { findRoomWithConnectionID } from "./utilities";
import { MultiplayerRoom } from "../game/MultiplayerRoom";

import { UserData } from "../universal";
//
import DOMPurify, { clearWindow } from "isomorphic-dompurify";
//
const BAD_MESSAGE_OBJECT = {
  message: "changeText",
  selector: "#chat-tray-error",
  value: "Message not sent: Bad chat validation."
};
const CLEAR_BAD_MESSAGE_OBJECT = {
  message: "changeText",
  selector: "#chat-tray-error",
  value: ""
};
//
const MAXIMUM_CHAT_MESSAGE_LENGTH = 256;
/**
 * Attempts to send a chat message to a scope.
 * @param {string} scope the scope/visibility of the message
 * @param {string} message the message
 * @param {universal.GameWebSocket<UserData>} socket the socket of the message sender.
 */
function sendChatMessage(
  scope: "room" | "global",
  message: string,
  socket: universal.GameWebSocket<UserData>
) {
  switch (scope) {
    case "room": {
      sendChatMessageToRoom(message, socket);
      break;
    }
    case "global": {
      sendChatMessageGlobally(message, socket);
      break;
    }
    default: {
      const playerName = socket.getUserData().getOwnerPlayerName();
      log.warn(`Unknown chat message scope: ${scope} from (${playerName})`);
      break;
    }
  }
}

/**
 * Attempts to send a chat message to a room.
 * @param {string} message the message
 * @param {universal.GameWebSocket<UserData>} socket the socket of the message sender.
 * @returns `true` If the message is sent, `false` otherwise.
 */
function sendChatMessageToRoom(
  message: string,
  socket: universal.GameWebSocket<UserData>
) {
  const socketConnectionID = socket.getUserData().connectionID;
  const playerName = socket.getUserData().getOwnerPlayerName();

  if (!socketConnectionID) {
    log.warn(`Socket has no ID.`);
    return false;
  }

  if (!validateMessage(message, socketConnectionID)) {
    log.warn(`Bad chat validation for ${playerName}`);
    return false;
  }

  const room = findRoomWithConnectionID(socketConnectionID, true);
  if (!room){
    log.warn(`Room doesn't exist for message from ${playerName}`);
    return false;
  }

  if (!(room instanceof MultiplayerRoom)){
    log.warn(`Room for message from ${playerName} is not multiplayer.`);
    return false;
  }

  // if the message starts with a "/", run the message
  // as a command instead.
  if (message.startsWith("/")) {
    room.runChatCommand(message, { sender: socket });
    return true;
  }

  room.addChatMessage(message, { sender: socket });
  return true;
}

/**
 * Attempts to send a chat message globally.
 * @param {string} message the message
 * @param {universal.GameWebSocket<UserData>} socket the socket of the message sender.
 */
function sendChatMessageGlobally(
  message: string,
  socket: universal.GameWebSocket<UserData>
) {
  const socketUserData = socket.getUserData();
  const connectionID = socketUserData.connectionID;

  if (!connectionID) {
    log.warn(`Socket has no ID.`);
    return;
  }

  const playerName = universal.getNameFromConnectionID(connectionID);

  if (!validateMessage(message, connectionID)) {
    log.warn(`Bad chat validation for ${connectionID} (${playerName})`);
    socket.send(JSON.stringify(BAD_MESSAGE_OBJECT));
    return;
  }
  sendGlobalChatMessage(message, socket);
}

/**
 * Validates a chat message whether its safe.
 * @param {string} message The message to validate.
 * @param {string} connectionID The connectionID socket of the sender.
 * @returns `true` if the message passed validation, false if not.
 */
function validateMessage(message: string, connectionID: string) {
  const playerName = universal.getNameFromConnectionID(connectionID);
  const notEmpty = message !== "";
  const notJustBlank = message.replace(/\s/g, "").length > 0;
  const notTooLong = message.length <= MAXIMUM_CHAT_MESSAGE_LENGTH;
  const notDangerous = DOMPurify.sanitize(message) === message;
  clearWindow();
  if (!(notEmpty && notJustBlank && notTooLong && notDangerous)) {
    log.warn(
      `Chat message of Socket ID ${connectionID} (${playerName}) failed validation.`
    );
    return false;
  }
  return true;
}

/**
 * Creates a global message object (for global chat).
 * @param {string} message The message to send.
 * @param {string} connectionID The socket connection ID of the sender.
 * This is used to get the sender's username.
 * @param {string} senderColor The color of the sender's name.
 * Usually the same as the rank name color of the sender.
 * @param {string|null} attribute The attribute of the message.
 * @returns The message object
 */
function createGlobalMessageObject(
  message: string,
  connectionID: string,
  senderColor: string | undefined,
  attribute?: string
) {
  const senderSocket = universal.getSocketFromConnectionID(connectionID);
  const playerName = universal.getNameFromConnectionID(connectionID);
  const userID = senderSocket?.getUserData().ownerUserID ?? null;
  const toReturn = {
    message: "addChatMessage",
    data: {
      sender: playerName,
      message: {
        sender: playerName,
        message: message,
        senderUserID: userID
      },
      attribute: attribute ?? "",
      location: "#chat-tray-message-container",
      senderColor: senderColor ?? "#ffffff"
    }
  };
  return toReturn;
}

/**
 * Sends a global chat message (in the global tray). This does not validate anything.
 * This method shouldn't be called on its own, it pass validation checks first.
 * @param message The message to send.
 * @param socket The socket of the message sender.
 */
function sendGlobalChatMessage(
  message: string,
  socket: universal.GameWebSocket<UserData>
) {
  const socketUserData = socket.getUserData();
  const connectionID = socketUserData.connectionID as string;
  const playerName = universal.getNameFromConnectionID(connectionID);
  const messageObject = createGlobalMessageObject(
    message,
    connectionID,
    socket?.getUserData().playerRank?.color
  );
  socket.publish("game", JSON.stringify(messageObject));
  socket.send(JSON.stringify(messageObject));
  socket.send(JSON.stringify(CLEAR_BAD_MESSAGE_OBJECT));
  log.info(
    `Socket ID ${connectionID} (${playerName}) sent message ${message} to global chat.`
  );
}
export { sendChatMessage };
