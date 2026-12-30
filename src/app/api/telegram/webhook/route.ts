import { timingSafeEqual } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  answerCallbackQuery,
  editTelegramMessage,
  notifyTelegram,
  sendTelegramMessage,
} from "@/lib/telegram";
import {
  BusinessRuleError,
  disburseAdvanceCore,
  reviewAdvanceCore,
  reviewExpenseClaimCore,
  type WalletActor,
} from "@/lib/wallet-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseEmailMap(rawValue: string | undefined): Record<string, string> {
  if (!rawValue) return {};
  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function parseChatUserMap(): Record<string, string> {
  return parseEmailMap(process.env.TELEGRAM_CHAT_USER_MAP);
}

function parseUserMap(): Record<string, string> {
  return parseEmailMap(process.env.TELEGRAM_USER_MAP);
}

function configuredChatIds(): string[] {
  return (process.env.TELEGRAM_CHAT_ID ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isAuthorizedChat(chatId: string): boolean {
  if (parseChatUserMap()[chatId]) return true;
  return configuredChatIds().includes(chatId);
}

async function resolveActor(chatId: string, telegramUserId?: string): Promise<WalletActor | null> {
  // Khi cấu hình TELEGRAM_USER_MAP: chỉ đúng user Telegram đã map mới được duyệt
  // (tránh việc thành viên khác trong cùng nhóm chat bấm hộ quyền Giám đốc/Kế toán)
  const userMap = parseUserMap();
  let email: string | undefined;
  if (telegramUserId && Object.keys(userMap).length > 0) {
    email = userMap[telegramUserId];
    if (!email) return null;
  } else {
    email = parseChatUserMap()[chatId] ?? process.env.TELEGRAM_ADMIN_EMAIL;
  }
  if (!email) {
    const director = await prisma.user.findFirst({
      where: { role: "DIRECTOR", isActive: true },
      orderBy: { createdAt: "asc" },
    });
    email = director?.email;
  }
  if (!email) return null;
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.isActive) return null;
  return { id: user.id, name: user.name, role: user.role };
}

interface TelegramUpdate {
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number };
    message?: { message_id?: number; chat?: { id?: number | string } };
  };
  message?: {
    text?: string;
    from?: { id?: number };
    chat?: { id?: number | string };
  };
}

function safeSecretEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json(
      { ok: false, error: "Chưa cấu hình TELEGRAM_WEBHOOK_SECRET" },
      { status: 503 }
    );
  }
  const headerSecret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!safeSecretEqual(headerSecret, secret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  if (callback) {
    const chatId = String(callback.message?.chat?.id ?? "");
    const messageId = Number(callback.message?.message_id ?? 0);
    const callbackId = String(callback.id ?? "");
    const data = String(callback.data ?? "");

    try {
      if (!isAuthorizedChat(chatId)) {
        await answerCallbackQuery(callbackId, "Chat này chưa được cấu hình quyền duyệt.");
        return Response.json({ ok: true });
      }
      const actor = await resolveActor(chatId, callback.from?.id ? String(callback.from.id) : undefined);
      if (!actor) {
        await answerCallbackQuery(callbackId, "Không tìm thấy tài khoản người duyệt đang hoạt động.");
        return Response.json({ ok: true });
      }

      const [kind, action, id] = data.split(":");
      if (!kind || !action || !id) {
        await answerCallbackQuery(callbackId, "Nút thao tác không hợp lệ.");
        return Response.json({ ok: true });
      }

      let resultText = "Đã xử lý";
      let toastText = "Đã xử lý";
      if (kind === "claim") {
        if (action !== "approve" && action !== "reject") {
          throw new BusinessRuleError("Hành động không hợp lệ");
        }
        const decision = action === "approve" ? "APPROVE" : "REJECT";
        const res = await reviewExpenseClaimCore(
          actor,
          id,
          decision,
          decision === "REJECT" ? "Từ chối nhanh qua Telegram" : undefined
        );
        toastText =
          decision === "APPROVE"
            ? `✅ Đã DUYỆT phiếu chi ${res.claimNo}`
            : `❌ Đã TỪ CHỐI phiếu chi ${res.claimNo}`;
        resultText = `${toastText} — ${res.engineerName} · ${res.categoryName} ${Math.round(res.amount).toLocaleString("vi-VN")} đ (${actor.name})`;
        await notifyTelegram(`${toastText}: ${res.categoryName} ${Math.round(res.amount).toLocaleString("vi-VN")} đ của ${res.engineerName} — người duyệt: ${actor.name}`);
      } else if (kind === "adv") {
        if (action === "approve" || action === "reject") {
          const decision = action === "approve" ? "APPROVE" : "REJECT";
          const res = await reviewAdvanceCore(
            actor,
            id,
            decision,
            decision === "REJECT" ? "Từ chối nhanh qua Telegram" : undefined
          );
          toastText =
            decision === "APPROVE"
              ? `✅ Đã DUYỆT tạm ứng ${res.requestNo}`
              : `❌ Đã TỪ CHỐI tạm ứng ${res.requestNo}`;
          resultText = `${toastText} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ (${actor.name})`;
          if (decision === "APPROVE") {
            await notifyTelegram(`${toastText}: ${Math.round(res.amount).toLocaleString("vi-VN")} đ — chờ Kế toán giải ngân (${actor.name})`);
          } else {
            await notifyTelegram(`${toastText}: ${Math.round(res.amount).toLocaleString("vi-VN")} đ (${actor.name})`);
          }
        } else if (action === "disburse") {
          const res = await disburseAdvanceCore(actor, id);
          toastText = `💸 Đã GIẢI NGÂN ${res.requestNo}`;
          resultText = `${toastText} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ cho ${res.engineerName} (${actor.name})`;
          await notifyTelegram(`${toastText}: ${Math.round(res.amount).toLocaleString("vi-VN")} đ cho ${res.engineerName} (${actor.name})`);
        } else {
          throw new BusinessRuleError("Hành động không hợp lệ");
        }
      } else {
        throw new BusinessRuleError("Loại chứng từ không hỗ trợ");
      }

      await answerCallbackQuery(callbackId, toastText);
      if (messageId) await editTelegramMessage(chatId, messageId, resultText);
    } catch (error) {
      const message =
        error instanceof BusinessRuleError
          ? error.message
          : "Có lỗi xử lý, vui lòng thử lại trên bản PC";
      await answerCallbackQuery(callbackId, message.slice(0, 180));
    }
    return Response.json({ ok: true });
  }

  const message = update.message;
  if (message?.text && typeof message.text === "string") {
    const chatId = String(message.chat?.id ?? "");
    const text = message.text.trim();
    if (isAuthorizedChat(chatId) && text.startsWith("/")) {
      const actor = await resolveActor(
        chatId,
        message.from?.id ? String(message.from.id) : undefined
      );
      const [commandRaw, ...args] = text.split(/\s+/);
      const command = commandRaw.toLowerCase().split("@")[0];

      if (command === "/duyet" || command === "/tuchoi") {
        if (!actor) {
          await sendTelegramMessage(chatId, "Không tìm thấy tài khoản người duyệt đang hoạt động cho chat này.");
          return Response.json({ ok: true });
        }
        const docNo = args[0];
        const reason = args.slice(1).join(" ").trim() || "Từ chối qua Telegram";
        if (!docNo) {
          await sendTelegramMessage(
            chatId,
            `Cách dùng: ${command} <mã phiếu> [lý do từ chối]\nVD: /duyet CT-2026-00001 hoặc /tuchoi UT-2026-00001 Thiếu chứng từ`
          );
          return Response.json({ ok: true });
        }
        try {
          const claim = await prisma.expenseClaim.findUnique({ where: { claimNo: docNo } });
          if (claim) {
            const res = await reviewExpenseClaimCore(
              actor,
              claim.id,
              command === "/duyet" ? "APPROVE" : "REJECT",
              command === "/tuchoi" ? reason : undefined
            );
            const reply =
              command === "/duyet"
                ? `✅ ${actor.name} đã DUYỆT phiếu chi ${res.claimNo} — ${res.categoryName} ${Math.round(res.amount).toLocaleString("vi-VN")} đ`
                : `❌ ${actor.name} đã TỪ CHỐI phiếu chi ${res.claimNo} — Lý do: ${reason}`;
            await sendTelegramMessage(chatId, reply);
            await notifyTelegram(reply);
          } else {
            const advance = await prisma.cashAdvanceRequest.findUnique({ where: { requestNo: docNo } });
            if (advance) {
              const res = await reviewAdvanceCore(
                actor,
                advance.id,
                command === "/duyet" ? "APPROVE" : "REJECT",
                command === "/tuchoi" ? reason : undefined
              );
              const reply =
                command === "/duyet"
                  ? `✅ ${actor.name} đã DUYỆT tạm ứng ${res.requestNo} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ (chờ Kế toán giải ngân)`
                  : `❌ ${actor.name} đã TỪ CHỐI tạm ứng ${res.requestNo} — Lý do: ${reason}`;
              await sendTelegramMessage(chatId, reply);
              await notifyTelegram(reply);
            } else {
              await sendTelegramMessage(chatId, `Không tìm thấy phiếu chi hay đề xuất tạm ứng mã "${docNo}".`);
            }
          }
        } catch (error) {
          const msg = error instanceof BusinessRuleError ? error.message : "Có lỗi xử lý, vui lòng thử lại trên bản PC";
          await sendTelegramMessage(chatId, `⚠️ ${msg}`);
        }
        return Response.json({ ok: true });
      }

      if (command === "/giaingan") {
        if (!actor) {
          await sendTelegramMessage(chatId, "Không tìm thấy tài khoản người duyệt đang hoạt động cho chat này.");
          return Response.json({ ok: true });
        }
        const docNo = args[0];
        if (!docNo) {
          await sendTelegramMessage(chatId, "Cách dùng: /giaingan <mã đề xuất tạm ứng>\nVD: /giaingan UT-2026-00001");
          return Response.json({ ok: true });
        }
        try {
          const advance = await prisma.cashAdvanceRequest.findUnique({ where: { requestNo: docNo } });
          if (!advance) {
            await sendTelegramMessage(chatId, `Không tìm thấy đề xuất tạm ứng "${docNo}".`);
            return Response.json({ ok: true });
          }
          const res = await disburseAdvanceCore(actor, advance.id);
          const reply = `💸 ${actor.name} đã GIẢI NGÂN ${res.requestNo} — ${Math.round(res.amount).toLocaleString("vi-VN")} đ cho ${res.engineerName}`;
          await sendTelegramMessage(chatId, reply);
          await notifyTelegram(reply);
        } catch (error) {
          const msg = error instanceof BusinessRuleError ? error.message : "Có lỗi xử lý, vui lòng thử lại trên bản PC";
          await sendTelegramMessage(chatId, `⚠️ ${msg}`);
        }
        return Response.json({ ok: true });
      }

      const [pendingAdv, pendingClaims] = await Promise.all([
        prisma.cashAdvanceRequest.count({ where: { status: "PENDING" } }),
        prisma.expenseClaim.count({ where: { status: "PENDING" } }),
      ]);
      await sendTelegramMessage(
        chatId,
        `ERPIRR Bot: đang chờ duyệt ${pendingAdv} tạm ứng và ${pendingClaims} phiếu chi.\n• Bấm nút trong tin nhắn thông báo để duyệt 1 chạm\n• Hoặc gõ: /duyet <mã phiếu>, /tuchoi <mã phiếu> <lý do>, /giaingan <mã tạm ứng>\nVD: /duyet CT-2026-00001`
      );
      await writeAudit({
        actor: null,
        action: "TELEGRAM_COMMAND",
        entityType: "TELEGRAM",
        summary: `Lệnh Telegram "${message.text.slice(0, 60)}" từ chat ${chatId}`,
      });
    }
  }
  return Response.json({ ok: true });
}
