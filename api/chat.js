
export default async function handler(req, res) {
  // السماح بطلبات POST فقط
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "الطريقة غير مسموحة."
    });
  }

  try {
    // التأكد من وجود مفتاح API في إعدادات Vercel
    const apiKey = process.env.OPENAI_API_KEY;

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

    // التحقق من الرسائل وتنظيفها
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

    if (!safeMessages.length ||
        safeMessages[safeMessages.length - 1].role !== "user") {
      return res.status(400).json({
        error: "أرسل رسالة صحيحة أولاً."
      });
    }

    // إرسال المحادثة إلى OpenAI
    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: "gpt-5.5",
          instructions:
            "أنت Gaeel AI، مساعد ذكي يتحدث العربية بوضوح واحترافية. " +
            "أجب بلغة المستخدم، وقدم إجابات مفيدة ودقيقة ومنظمة. " +
            "ساعد في التعليم والبرمجة والكتابة والإبداع.",
          input: safeMessages,
          max_output_tokens: 2000
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("OpenAI API error:", data.error?.message);

      return res.status(502).json({
        error: "تعذر الحصول على رد من خدمة الذكاء الاصطناعي."
      });
    }

    const reply = data.output_text;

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
