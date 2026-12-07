// Short, original practice sets. Each row contains a prompt, four options, the
// one-based answer index and an explanation that a learner can review.
const sets = [
  ['Fractions', [
    ['Which fraction equals one half?', ['2/3','3/6','1/4','3/5'],2,'Dividing the numerator and denominator of 3/6 by 3 gives 1/2.'],
    ['What is 1/3 + 1/6?', ['1/9','2/9','1/2','2/3'],3,'One third is two sixths. Three sixths equals one half.'],
    ['Which fraction is the greatest?', ['3/8','1/8','5/8','2/8'],3,'With the same denominator, the greatest numerator gives the greatest fraction.'],
    ['A ribbon is 3/4 metre long. How many quarter metres is that?', ['1','2','3','4'],3,'Three quarters consists of three equal quarter-metre pieces.'],
  ]],
  ['Integers', [
    ['What is −8 + 5?', ['−13','−3','3','13'],2,'Move five places right from −8 on the number line to reach −3.'],
    ['Which integer is closest to zero?', ['−7','−4','3','−1'],4,'The distance from −1 to zero is one unit.'],
    ['A temperature of −2°C falls by 4°C. What is it now?', ['2°C','6°C','−6°C','−4°C'],3,'Subtract 4 from −2 to get −6.'],
    ['What is (−3) × (−4)?', ['−12','12','−7','7'],2,'The product of two negative numbers is positive.'],
  ]],
  ['Linear equations', [
    ['If 3x + 1 = 16, what is x?', ['3','4','5','6'],3,'Subtract 1, then divide 15 by 3.'],
    ['Which equation has x = 4 as a solution?', ['2x = 6','x + 3 = 7','3x = 9','x − 1 = 5'],2,'Substituting 4 gives 4 + 3 = 7.'],
    ['If x/5 = 3, what is x?', ['8','2','15','10'],3,'Multiply both sides by 5.'],
    ['A number doubled and reduced by 5 equals 9. What is it?', ['2','4','7','14'],3,'Adding 5 gives twice the number as 14, so the number is 7.'],
  ]],
  ['Coordinate geometry', [
    ['Which point lies on the y-axis?', ['(3, 0)','(0, 3)','(2, 2)','(3, 1)'],2,'Every point on the y-axis has x-coordinate zero.'],
    ['In which quadrant is (−2, 3)?', ['I','II','III','IV'],2,'A negative x-coordinate and a positive y-coordinate place the point in quadrant II.'],
    ['What is the ordinate of (5, −4)?', ['5','4','−4','−5'],3,'The ordinate is the second coordinate.'],
    ['From the origin, move 2 left and 1 down. Where do you arrive?', ['(2, 1)','(−2, 1)','(2, −1)','(−2, −1)'],4,'Left decreases x and down decreases y.'],
  ]],
  ['Arithmetic progressions', [
    ['What follows 4, 7, 10 in an arithmetic progression?', ['11','12','13','14'],3,'The common difference is 3.'],
    ['What is the tenth term of 2, 4, 6, …?', ['18','20','22','24'],2,'The nth term is 2n, giving 20 at n = 10.'],
    ['Which sequence has a constant difference?', ['1, 2, 4','2, 5, 8','1, 4, 9','2, 6, 18'],2,'Both successive differences in 2, 5, 8 equal 3.'],
    ['What is the sum of the first five positive even numbers?', ['15','20','25','30'],4,'Add 2 + 4 + 6 + 8 + 10 to get 30.'],
  ]],
  ['Sets', [
    ['How many subsets does a three-element set have?', ['3','6','8','9'],3,'Each element can be included or excluded, giving 2³ subsets.'],
    ['What is {1, 2} ∩ {2, 3}?', ['{1, 3}','{2}','{1, 2, 3}','{}'],2,'Intersection keeps elements present in both sets.'],
    ['Which set is empty?', ['Even prime numbers','Positive integers below 1','Multiples of 2','Odd primes below 5'],2,'The smallest positive integer is 1.'],
    ['If two disjoint sets have 4 and 5 elements, how many elements are in their union?', ['1','4','9','20'],3,'Disjoint sets share no elements, so their sizes add.'],
  ]],
  ['Differentiation', [
    ['For f(x) = x³, what is f′(2)?', ['6','8','12','16'],3,'The derivative is 3x². At 2 its value is 12.'],
    ['Which function has derivative 0 everywhere?', ['x','x²','7','2x'],3,'A constant has zero rate of change.'],
    ['What is the slope of y = 5x − 3?', ['−3','2','5','8'],3,'The coefficient of x gives the constant slope of a straight line.'],
    ['For y = (2x + 1)², what is dy/dx?', ['2x + 1','2(2x + 1)','4(2x + 1)','4x²'],3,'The chain rule multiplies the outer derivative by the inner derivative, 2.'],
  ]],
];
export const schoolQuizzes = sets.map(([title, rows], index) => {
  const id = 'class-' + (index + 6);
  return { id: id + '-maths', topicId: id, title: 'Class ' + (index + 6) + ' · ' + title,
    questions: rows.map(([prompt, options, correct, explanation], i) => ({
      id: id + '-maths-' + (i+1), prompt, options: options.map((text,j)=>({id:String(j+1),text})),
      correctOptionId:String(correct), explanation,
    })),
  };
});
