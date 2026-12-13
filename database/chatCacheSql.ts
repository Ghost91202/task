// Bind one JSON array instead of preparing two statements per message.
export const saveMessages = `
  INSERT INTO local_messages(user_id,id,conversation_id,client_message_id,payload_json,created_at)
  SELECT $user,json_extract(value,'$.id'),json_extract(value,'$.conversation_id'),
         json_extract(value,'$.client_message_id'),value,json_extract(value,'$.created_at')
  FROM json_each($batch) WHERE true
  ON CONFLICT(user_id,id) DO UPDATE SET payload_json=excluded.payload_json
  WHERE local_messages.payload_json IS NOT excluded.payload_json`;

export const acknowledgeMessages = `
  DELETE FROM local_pending_messages WHERE user_id=$user AND conversation_id=$conversation
  AND client_message_id IN (
    SELECT json_extract(value,'$.client_message_id') FROM json_each($batch)
    WHERE json_extract(value,'$.sender_id')=$user
  )`;

export const saveInbox = `
  INSERT INTO local_inbox_conversations(user_id,conversation_id,payload_json,is_pinned,last_message_at,updated_at)
  SELECT $user,json_extract(value,'$.conversation_id'),value,
         coalesce(json_extract(value,'$.is_pinned'),0),json_extract(value,'$.last_message_at'),$now
  FROM json_each($batch) WHERE true
  ON CONFLICT(user_id,conversation_id) DO UPDATE SET payload_json=excluded.payload_json,
    is_pinned=excluded.is_pinned,last_message_at=excluded.last_message_at,updated_at=excluded.updated_at
  WHERE local_inbox_conversations.payload_json IS NOT excluded.payload_json`;
