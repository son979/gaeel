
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

    // الاحتفاظ بآخر 10 رسائل لتقليل حجم الطلب.
    const recentMessages = messages
      .filter(message =>
        message &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string"
      )
      .slice(-10);

    if (
      !recentMessages.length ||
      recentMessages[recentMessages.length - 1].role !== "user"
    ) {
      return res.status(400).json({
        error: "أرسل رسالة صحيحة أولاً."
      });
    }

    // تحديد حجم سجل المحادثة.
    let remainingChars = 45000;

    const safeMessages = [];

    for (let i = recentMessages.length - 1; i >= 0; i--) {
      const message = recentMessages[i];

      const isLatest = i === recentMessages.length - 1;

      const maxLength = isLatest ? 30000 : 2500;

      const allowedLength = Math.min(
        message.content.length,
        maxLength,
        remainingChars
      );

      if (allowedLength <= 0) continue;

      safeMessages.unshift({
        role: message.role,
        content: message.content.slice(-allowedLength),
        image:
          message.role === "user" &&
          typeof message.image === "string" &&
          /^data:image\/(jpeg|png|webp);base64,/.test(message.image) &&
          message.image.length <= 1000000
            ? message.image
            : null
      });

      remainingChars -= allowedLength;
    }

    if (
      !safeMessages.length ||
      safeMessages[safeMessages.length - 1].role !== "user"
    ) {
      return res.status(400).json({
        error: "تعذر تجهيز الرسالة الأخيرة."
      });
    }

    // الاحتفاظ بآخر صورتين فقط.
    let imageCount = 0;

    for (let i = safeMessages.length - 1; i >= 0; i--) {
      if (safeMessages[i].image) {
        imageCount++;

        if (imageCount > 2) {
          safeMessages[i].image = null;
        }
      }
    }

    const hasImage = safeMessages.some(
      message => message.image
    );

    // الحفاظ على النماذج الحالية.
    const model = hasImage
      ? "nvidia/nemotron-3.5-super-vl:free"
      : "liquid/lfm-3-1.7b:free";

    const formattedMessages = safeMessages.map(message => {
      if (!message.image) {
        return {
          role: message.role,
          content: message.content
        };
      }

      return {
        role: message.role,
        content: [
          {
            type: "text",
            text: message.content
          },
          {
            type: "image_url",
            image_url: {
              url: message.image
            }
          }
        ]
      };
    });

    const controller = new AbortController();

    const timeout = setTimeout(() => {
      controller.abort();
    }, 55000);

    let response;

    try {
      response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`,
            "HTTP-Referer": "https://gaeel-five.vercel.app",
            "X-Title": "Gaeel AI"
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "system",
                content:
                  "أنت Gaeel AI، مساعد ذكي يتحدث العربية بوضوح واحترافية. أجب بلغة المستخدم، وقدم إجابات مفيدة ودقيقة ومنظمة. ساعد في التعليم والبرمجة والكتابة والإبداع. عند مراجعة الأكواد، افهم الكود والسياق قبل اقتراح التعديلات. عندما تستقبل صورة، افحص محتواها بعناية، وصف ما يظهر فيها، ولا تخترع تفاصيل غير واضحة."
              },
              ...formattedMessages
            ],
            max_tokens: 2000
          })
        }
      );
    } finally {
      clearTimeout(timeout);
    }

    // قراءة الاستجابة بطريقة تتحمل الأخطاء.
    const responseText = await response.text();

    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      console.error(
        "OpenRouter returned invalid JSON:",
        response.status
      );

      return res.status(502).json({
        error: "وصل رد غير مفهوم من خدمة الذكاء الاصطناعي."
      });
    }

    if (!response.ok) {
      console.error(
        "OpenRouter API error:",
        response.status,
        data.error?.message || data
      );

      return res.status(502).json({
        error:
          data.error?.message ||
          "تعذر الحصول على رد من خدمة الذكاء الاصطناعي."
      });
    }

    const choice = data.choices?.[0];
    const message = choice?.message;
    const content = message?.content;

    // بعض النماذج تعيد المحتوى كنص.
    let reply = "";

    if (typeof content === "string") {
      reply = content;
    }

    // وبعضها يعيده على هيئة أجزاء.
    else if (Array.isArray(content)) {
      reply = content
        .map(part => {
          if (typeof part === "string") {
            return part;
          }

          if (typeof part?.text === "string") {
            return part.text;
          }

          return "";
        })
        .join("");
    }

    reply = reply.trim();

    if (!reply) {
      console.error(
        "Empty AI response:",
        {
          model,
          finish_reason: choice?.finish_reason,
          refusal: message?.refusal
        }
      );

      return res.status(502).json({
        error:
          message?.refusal ||
          "لم يُرجع النموذج نصًا. حاول مرة أخرى."
      });
    }

    return res.status(200).json({
      reply,
      model
    });

  } catch (error) {
    console.error("Gaeel server error:", error);

    if (error.name === "AbortError") {
      return res.status(504).json({
        error: "استغرق الرد وقتًا طويلًا. حاول مرة أخرى."
      });
    }

    return res.status(500).json({
      error: "حدث خطأ داخلي في الخادم. حاول مرة أخرى."
    });
  }
}
