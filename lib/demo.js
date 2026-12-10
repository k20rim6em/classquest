// Prepared demo lecture: the same rounds in every take, with or without internet.
const DEMO = [
  {
    lines: [
      'النهارده هنتكلم عن الـ learning rate.',
      'الـ learning rate ده حجم الخطوة اللي الموديل بيمشيها في كل update.',
      'لو الخطوة كبيرة أوي، هنعدي الـ minimum، والـ loss ساعتها بيفضل يتنطط، وممكن كمان يعمل diverge ويوصل لـ NaN.',
    ],
    why: 'The lecturer finished explaining a too-large learning rate; a prediction fits a cause and effect.',
    round: {
      type: 'predict', concept: 'Learning rate', botAcc: 0.7,
      q: 'You set the learning rate to 10. What will most likely happen to the loss?',
      options: ['Training becomes very slow', 'It bounces or explodes to NaN', 'It drops smoothly', 'Gradients stop'],
      correct: 1,
      explain: 'Too large a step overshoots the minimum.',
      tip: 'Draw a ball rolling in a valley: big steps jump over the bottom, small steps settle in it.',
      rematch: {
        type: 'quiz', q: "A model's loss keeps jumping up and down between epochs. What is the first thing to try?",
        options: ['Increase the learning rate', 'Lower the learning rate', 'Add more layers', 'Remove the loss function'],
        correct: 1, explain: 'Smaller steps stop the model from overshooting.',
      },
    },
  },
  {
    lines: [
      'طيب الموديل بيتعلم إزاي؟ عن طريق الـ backpropagation.',
      'الـ backprop بتحسب الـ gradient بتاع كل weight باستخدام الـ chain rule، وبنمشي من الـ output راجعين لورا ناحية الـ input.',
    ],
    why: 'المحاضر خلص شرح الـ backprop، وسؤال مباشر يناسب فكرة واضحة.',
    round: {
      type: 'quiz', concept: 'Backpropagation', botAcc: 0.58,
      q: 'الـ backpropagation بتعتمد على أنهي قاعدة علشان تحسب الـ gradients ورا؟',
      options: ['الـ chain rule', 'قاعدة Bayes', 'قاعدة الجمع', 'نظرية فيثاغورث'],
      correct: 0,
      explain: 'الـ chain rule بتفكك المشتقة طبقة طبقة من الـ output للـ input.',
      tip: 'ارسم network صغير من 3 layers وامشي بالـ gradient خطوة خطوة.',
      rematch: {
        type: 'quiz', q: 'During backpropagation, layer A feeds into layer B. How do their local derivatives combine?',
        options: ['Multiply them', 'Add them', 'Average them', 'Use only the first one'],
        correct: 0, explain: 'The chain rule multiplies the local derivatives along the path.',
      },
    },
  },
  {
    lines: [
      'فيه كمان حاجة اسمها learning rate schedule.',
      'بنبدأ بخطوة كبيرة، وكل ما نقرب من الـ minimum بنصغّر الخطوة، علشان نستقر عند القاع.',
    ],
    why: 'The lecturer described a schedule; a plausible wrong statement tests real understanding.',
    round: {
      type: 'spot', concept: 'LR schedule', botAcc: 0.35,
      q: 'Spot the mistake: "Learning rate decay makes the steps bigger over time so the model converges faster."',
      options: [
        'Decay makes steps smaller, to settle near the minimum',
        'Nothing is wrong',
        'Decay only works on CNNs',
        'Decay removes the loss function',
      ],
      correct: 0,
      explain: 'Decay shrinks the step so the model settles at the bottom of the valley.',
      tip: 'Show the ball rolling into a valley with shrinking steps, then run a rematch.',
      rematch: {
        type: 'quiz', q: 'Why do we shrink the learning rate as training goes on?',
        options: ['To settle near the minimum without bouncing', 'To make training slower on purpose', 'To add more data', 'To remove noise from labels'],
        correct: 0, explain: 'Smaller steps near the end let the model settle in the valley.',
      },
    },
  },
  {
    lines: ['السؤال المهم: هل أي learning rate أكبر معناه تدريب أسرع وأحسن؟'],
    why: 'Teach-the-bot reinforces the concept the class just got wrong.',
    round: {
      type: 'teach', concept: 'Learning rate', botAcc: 0.85,
      q: 'كل ما الـ learning rate يكبر يبقى أحسن، عشان الموديل يتعلم أسرع!',
      options: [],
      explain: 'لأ، لو كبير أوي هيعدي الـ minimum والـ loss هيتنطط.',
      keywords: ['minimum', 'overshoot', 'يعدي', 'يتنطط', 'diverge', 'bounce', 'too large', 'too big', 'كبير'],
      botReply: 'آه فهمت! الخطوة الكبيرة بتعدي الـ minimum. شكراً!',
    },
  },
];

module.exports = DEMO;
