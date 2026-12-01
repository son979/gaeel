
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "الطريقة غير مسموحة."
    });
  }

  try {
    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "لم يتم إعداد مفتاح الذكاء الاصطناعي في الخادم."
      });
    }

    const messages = req.body?.messages;

    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({
        error: "الرسائل غير صحيحة."
      });
    }

    const safeMessages = messages
      .filter(message =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string"
      )
      .slice(-30)
      .map(message => ({
        role: message.role,
        content: message.content.slice(0, 12000)
      }));

    if (
      !safeMessages.length ||
      safeMessages[safeMessages.length - 1].role !== "user"
    ) {
      return res.status(400).json({
        error: "أرسل رسالة صحيحة أولاً."
      });
    }

    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
          "HTTP-Referer": "https://gaeel-five.vercel.app",
          "X-Title": "Gaeel AI"
        },
        body: JSON.stringify({
          model: "meta-llama/llama-3.3-70b-instruct:free",
          messages: [
            {
              role: "system",
              content:
                "أنت Gaeel AI، مساعد ذكي يتحدث العربية بوضوح واحترافية. أجب بلغة المستخدم، وقدم إجابات مفيدة ودقيقة ومنظمة. ساعد في التعليم والبرمجة والكتابة والإبداع."
            },
            ...safeMessages
          ],
          max_tokens: 2000
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("OpenRouter API error:", data.error?.message);

      return res.status(502).json({
        error: "تعذر الحصول على رد من خدمة الذكاء الاصطناعي."
      });
    }

    const reply = data.choices?.[0]?.message?.content;

    if (!reply) {
      return res.status(502).json({
        error: "لم يصل رد نصي من الذكاء الاصطناعي."
      });
    }

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Gaeel server error:", error);

    return res.status(500).json({
      error: "حدث خطأ داخلي. حاول مرة أخرى."
    });
  }
}
