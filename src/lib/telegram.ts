export interface TelegramInlineButton {
  text: string;
  callback_data: string;
}

export interface TelegramReplyMarkup {
  inline_keyboard: TelegramInlineButton[][];
}

function botToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN || null;
}

function configuredChatIds(): string[] {
  return (process.env.TELEGRAM_CHAT_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function callApi(method: string, payload: Record<string, unknown>): Promise<void> {
  const token = botToken();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Không để lỗi thông báo làm hỏng nghiệp vụ chính
  }
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string,
  replyMarkup?: TelegramReplyMarkup
): Promise<void> {
  if (!botToken()) return;
  await callApi("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

/**
 * Gửi thông báo tới toàn bộ chat trong TELEGRAM_CHAT_ID (có thể nhiều ID cách nhau dấu phẩy).
 * Bỏ qua an toàn nếu chưa cấu hình TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID.
 */
export async function notifyTelegram(
  text: string,
  replyMarkup?: TelegramReplyMarkup
): Promise<void> {
  if (!botToken()) return;
  for (const chatId of configuredChatIds()) {
    await sendTelegramMessage(chatId, text, replyMarkup);
  }
}

export async function answerCallbackQuery(callbackQueryId: string, text: string): Promise<void> {
  if (!botToken()) return;
  await callApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text: text.slice(0, 190),
    show_alert: false,
  });
}

export async function editTelegramMessage(
  chatId: string | number,
  messageId: number,
  text: string
): Promise<void> {
  if (!botToken()) return;
  await callApi("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    disable_web_page_preview: true,
  });
}

/** Reply markup cho phiếu chi / tạm ứng: Duyệt / Từ chối (và Giải ngân với tạm ứng đã duyệt) */
export function decisionButtons(
  kind: "claim" | "adv",
  id: string,
  options?: { includeDisburse?: boolean }
): TelegramReplyMarkup {
  if (options?.includeDisburse) {
    return {
      inline_keyboard: [[{ text: "💸 Giải ngân", callback_data: `adv:disburse:${id}` }]],
    };
  }
  const prefix = kind === "claim" ? "claim" : "adv";
  return {
    inline_keyboard: [
      [
        {
          text: kind === "claim" ? "✅ Duyệt chi" : "✅ Duyệt tạm ứng",
          callback_data: `${prefix}:approve:${id}`,
        },
        {
          text: "❌ Từ chối",
          callback_data: `${prefix}:reject:${id}`,
        },
      ],
    ],
  };
}
