// Generated from backend/src/quizzes.js and catalog.js for the local rooms stand-in.
// Used only until the backend ships self-paced rooms (docs/self-paced-rooms.md).

export interface MockQuestion { id: string; prompt: string; options: { id: string; text: string }[]; correctOptionId: string; explanation: string }
export interface MockQuiz { id: string; title: string; topicId: string; questions: MockQuestion[] }

export const subjects = [
  {
    "id": "polity",
    "title": "Polity"
  },
  {
    "id": "geography",
    "title": "Geography"
  },
  {
    "id": "history",
    "title": "History"
  },
  {
    "id": "economy",
    "title": "Economy"
  },
  {
    "id": "environment",
    "title": "Environment"
  },
  {
    "id": "science",
    "title": "General Science"
  }
];

export const topics = [
  {
    "id": "constitution",
    "subjectId": "polity",
    "title": "Constitution"
  },
  {
    "id": "parliament",
    "subjectId": "polity",
    "title": "Parliament"
  },
  {
    "id": "physical-geography",
    "subjectId": "geography",
    "title": "Physical Geography"
  },
  {
    "id": "climate",
    "subjectId": "geography",
    "title": "Climate"
  },
  {
    "id": "national-movement",
    "subjectId": "history",
    "title": "National Movement"
  },
  {
    "id": "money-and-banking",
    "subjectId": "economy",
    "title": "Money and Banking"
  },
  {
    "id": "ecology",
    "subjectId": "environment",
    "title": "Ecology"
  },
  {
    "id": "human-biology",
    "subjectId": "science",
    "title": "Human Biology"
  }
];

export const quizzes: MockQuiz[] = [
  {
    "id": "indian-polity",
    "title": "Indian Constitution Basics",
    "topicId": "constitution",
    "questions": [
      {
        "id": "polity-1",
        "prompt": "Which part of the Constitution contains Fundamental Rights?",
        "options": [
          {
            "id": "1",
            "text": "Part I"
          },
          {
            "id": "2",
            "text": "Part II"
          },
          {
            "id": "3",
            "text": "Part III"
          },
          {
            "id": "4",
            "text": "Part IV"
          }
        ],
        "correctOptionId": "3",
        "explanation": "Part III contains Fundamental Rights. Part IV contains the Directive Principles."
      },
      {
        "id": "polity-2",
        "prompt": "In which house of Parliament must a Money Bill be introduced?",
        "options": [
          {
            "id": "1",
            "text": "Lok Sabha"
          },
          {
            "id": "2",
            "text": "Rajya Sabha"
          },
          {
            "id": "3",
            "text": "Either house"
          },
          {
            "id": "4",
            "text": "A joint sitting"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Article 109 requires a Money Bill to be introduced in the Lok Sabha."
      },
      {
        "id": "polity-3",
        "prompt": "Which article provides the right to move the Supreme Court to enforce Fundamental Rights?",
        "options": [
          {
            "id": "1",
            "text": "Article 14"
          },
          {
            "id": "2",
            "text": "Article 19"
          },
          {
            "id": "3",
            "text": "Article 21"
          },
          {
            "id": "4",
            "text": "Article 32"
          }
        ],
        "correctOptionId": "4",
        "explanation": "Article 32 guarantees the right to move the Supreme Court for enforcement of Fundamental Rights."
      },
      {
        "id": "polity-4",
        "prompt": "Who chairs the Rajya Sabha ex officio?",
        "options": [
          {
            "id": "1",
            "text": "The President"
          },
          {
            "id": "2",
            "text": "The Vice-President"
          },
          {
            "id": "3",
            "text": "The Prime Minister"
          },
          {
            "id": "4",
            "text": "The Speaker of the Lok Sabha"
          }
        ],
        "correctOptionId": "2",
        "explanation": "The Vice-President is the ex officio Chairman of the Rajya Sabha."
      }
    ]
  },
  {
    "id": "indian-geography",
    "title": "Physical Geography of India",
    "topicId": "physical-geography",
    "questions": [
      {
        "id": "geo-1",
        "prompt": "Which body of water does the Narmada flow into?",
        "options": [
          {
            "id": "1",
            "text": "Bay of Bengal"
          },
          {
            "id": "2",
            "text": "Arabian Sea"
          },
          {
            "id": "3",
            "text": "Palk Strait"
          },
          {
            "id": "4",
            "text": "Chilika Lake"
          }
        ],
        "correctOptionId": "2",
        "explanation": "The Narmada flows west into the Gulf of Khambhat, an inlet of the Arabian Sea."
      },
      {
        "id": "geo-2",
        "prompt": "Which island group lies in the Arabian Sea?",
        "options": [
          {
            "id": "1",
            "text": "Andaman Islands"
          },
          {
            "id": "2",
            "text": "Nicobar Islands"
          },
          {
            "id": "3",
            "text": "Lakshadweep"
          },
          {
            "id": "4",
            "text": "Sriharikota"
          }
        ],
        "correctOptionId": "3",
        "explanation": "Lakshadweep lies in the Arabian Sea off the southwestern coast of India."
      },
      {
        "id": "geo-3",
        "prompt": "Which imaginary line passes through central India?",
        "options": [
          {
            "id": "1",
            "text": "Equator"
          },
          {
            "id": "2",
            "text": "Tropic of Capricorn"
          },
          {
            "id": "3",
            "text": "Arctic Circle"
          },
          {
            "id": "4",
            "text": "Tropic of Cancer"
          }
        ],
        "correctOptionId": "4",
        "explanation": "The Tropic of Cancer lies near 23.5° north and crosses central India."
      },
      {
        "id": "geo-4",
        "prompt": "Which coastal range runs along the western edge of the Deccan Plateau?",
        "options": [
          {
            "id": "1",
            "text": "Western Ghats"
          },
          {
            "id": "2",
            "text": "Eastern Ghats"
          },
          {
            "id": "3",
            "text": "Aravalli Range"
          },
          {
            "id": "4",
            "text": "Shivalik Hills"
          }
        ],
        "correctOptionId": "1",
        "explanation": "The Western Ghats run roughly parallel to the western coast along the edge of the plateau."
      }
    ]
  },
  {
    "id": "indian-parliament",
    "title": "How Parliament Works",
    "topicId": "parliament",
    "questions": [
      {
        "id": "parliament-1",
        "prompt": "Which house can be dissolved?",
        "options": [
          {
            "id": "1",
            "text": "Rajya Sabha"
          },
          {
            "id": "2",
            "text": "Lok Sabha"
          },
          {
            "id": "3",
            "text": "Both houses"
          },
          {
            "id": "4",
            "text": "Neither house"
          }
        ],
        "correctOptionId": "2",
        "explanation": "The Lok Sabha can be dissolved. The Rajya Sabha is a continuing house."
      },
      {
        "id": "parliament-2",
        "prompt": "To which house is the Union Council of Ministers collectively responsible?",
        "options": [
          {
            "id": "1",
            "text": "Lok Sabha"
          },
          {
            "id": "2",
            "text": "Rajya Sabha"
          },
          {
            "id": "3",
            "text": "Both houses jointly"
          },
          {
            "id": "4",
            "text": "Neither house"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Article 75 makes the Council of Ministers collectively responsible to the Lok Sabha."
      },
      {
        "id": "parliament-3",
        "prompt": "Who normally presides over the Lok Sabha?",
        "options": [
          {
            "id": "1",
            "text": "The Vice-President"
          },
          {
            "id": "2",
            "text": "The President"
          },
          {
            "id": "3",
            "text": "The Speaker"
          },
          {
            "id": "4",
            "text": "The Prime Minister"
          }
        ],
        "correctOptionId": "3",
        "explanation": "The Lok Sabha elects its Speaker, who presides over its sittings."
      },
      {
        "id": "parliament-4",
        "prompt": "What fraction of Rajya Sabha members retire approximately every two years?",
        "options": [
          {
            "id": "1",
            "text": "One-half"
          },
          {
            "id": "2",
            "text": "One-quarter"
          },
          {
            "id": "3",
            "text": "All members"
          },
          {
            "id": "4",
            "text": "One-third"
          }
        ],
        "correctOptionId": "4",
        "explanation": "Approximately one-third retire every two years under Article 83."
      }
    ]
  },
  {
    "id": "weather-and-climate",
    "title": "Weather and Climate Basics",
    "topicId": "climate",
    "questions": [
      {
        "id": "climate-1",
        "prompt": "What does a barometer measure?",
        "options": [
          {
            "id": "1",
            "text": "Wind speed"
          },
          {
            "id": "2",
            "text": "Atmospheric pressure"
          },
          {
            "id": "3",
            "text": "Humidity"
          },
          {
            "id": "4",
            "text": "Rainfall"
          }
        ],
        "correctOptionId": "2",
        "explanation": "A barometer measures atmospheric pressure."
      },
      {
        "id": "climate-2",
        "prompt": "What process forms clouds as moist air cools to its dew point?",
        "options": [
          {
            "id": "1",
            "text": "Evaporation"
          },
          {
            "id": "2",
            "text": "Melting"
          },
          {
            "id": "3",
            "text": "Condensation"
          },
          {
            "id": "4",
            "text": "Infiltration"
          }
        ],
        "correctOptionId": "3",
        "explanation": "Water vapour condenses into tiny droplets as saturated air cools."
      },
      {
        "id": "climate-3",
        "prompt": "What primarily causes the seasonal reversal of monsoon winds?",
        "options": [
          {
            "id": "1",
            "text": "Differential heating of land and sea"
          },
          {
            "id": "2",
            "text": "Tides"
          },
          {
            "id": "3",
            "text": "Earthquakes"
          },
          {
            "id": "4",
            "text": "Volcanic ash"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Land and sea heat at different rates across seasons, helping shift pressure patterns and winds."
      },
      {
        "id": "climate-4",
        "prompt": "Which term describes average weather conditions over many years?",
        "options": [
          {
            "id": "1",
            "text": "Humidity"
          },
          {
            "id": "2",
            "text": "Precipitation"
          },
          {
            "id": "3",
            "text": "Forecast"
          },
          {
            "id": "4",
            "text": "Climate"
          }
        ],
        "correctOptionId": "4",
        "explanation": "Climate describes the long-term patterns of weather in an area."
      }
    ]
  },
  {
    "id": "national-movement-basics",
    "title": "Indian National Movement",
    "topicId": "national-movement",
    "questions": [
      {
        "id": "history-1",
        "prompt": "Which movement is associated with Gandhi’s 1930 march to Dandi?",
        "options": [
          {
            "id": "1",
            "text": "Quit India Movement"
          },
          {
            "id": "2",
            "text": "Civil Disobedience Movement"
          },
          {
            "id": "3",
            "text": "Swadeshi Movement"
          },
          {
            "id": "4",
            "text": "Home Rule Movement"
          }
        ],
        "correctOptionId": "2",
        "explanation": "The Dandi March challenged the colonial salt laws and launched the Civil Disobedience Movement."
      },
      {
        "id": "history-2",
        "prompt": "In which year was the Quit India Movement launched?",
        "options": [
          {
            "id": "1",
            "text": "1919"
          },
          {
            "id": "2",
            "text": "1920"
          },
          {
            "id": "3",
            "text": "1930"
          },
          {
            "id": "4",
            "text": "1942"
          }
        ],
        "correctOptionId": "4",
        "explanation": "The Indian National Congress launched the movement in August 1942."
      },
      {
        "id": "history-3",
        "prompt": "In which present-day state is Champaran, where Gandhi led a satyagraha in 1917?",
        "options": [
          {
            "id": "1",
            "text": "Bihar"
          },
          {
            "id": "2",
            "text": "Gujarat"
          },
          {
            "id": "3",
            "text": "Odisha"
          },
          {
            "id": "4",
            "text": "Maharashtra"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Champaran is in Bihar. The satyagraha addressed grievances of indigo cultivators."
      },
      {
        "id": "history-4",
        "prompt": "Which 1905 decision gave impetus to the Swadeshi Movement?",
        "options": [
          {
            "id": "1",
            "text": "Reversal of the salt duties"
          },
          {
            "id": "2",
            "text": "Abolition of the zamindari system"
          },
          {
            "id": "3",
            "text": "Partition of Bengal"
          },
          {
            "id": "4",
            "text": "Formation of the Constituent Assembly"
          }
        ],
        "correctOptionId": "3",
        "explanation": "The British partition of Bengal in 1905 prompted protests, boycotts and support for Indian-made goods."
      }
    ]
  },
  {
    "id": "inflation-and-money",
    "title": "Inflation and Money",
    "topicId": "money-and-banking",
    "questions": [
      {
        "id": "economy-1",
        "prompt": "What does inflation measure?",
        "options": [
          {
            "id": "1",
            "text": "A sustained increase in the general price level"
          },
          {
            "id": "2",
            "text": "An increase in one particular price"
          },
          {
            "id": "3",
            "text": "A fall in total employment"
          },
          {
            "id": "4",
            "text": "A rise in the value of money"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Inflation is a rise in the general price level over time."
      },
      {
        "id": "economy-2",
        "prompt": "What does the Consumer Price Index track?",
        "options": [
          {
            "id": "1",
            "text": "Stock market returns"
          },
          {
            "id": "2",
            "text": "Prices of a representative basket of consumer goods and services"
          },
          {
            "id": "3",
            "text": "Only export prices"
          },
          {
            "id": "4",
            "text": "The total volume of bank deposits"
          }
        ],
        "correctOptionId": "2",
        "explanation": "The CPI tracks how prices change for a representative consumer basket."
      },
      {
        "id": "economy-3",
        "prompt": "Which institution issues most banknotes in India?",
        "options": [
          {
            "id": "1",
            "text": "State Bank of India"
          },
          {
            "id": "2",
            "text": "NITI Aayog"
          },
          {
            "id": "3",
            "text": "Reserve Bank of India"
          },
          {
            "id": "4",
            "text": "Securities and Exchange Board of India"
          }
        ],
        "correctOptionId": "3",
        "explanation": "The RBI issues Indian banknotes other than the one-rupee note, which is issued by the Government of India."
      },
      {
        "id": "economy-4",
        "prompt": "If prices rise while nominal income stays the same, what usually happens to purchasing power?",
        "options": [
          {
            "id": "1",
            "text": "It doubles"
          },
          {
            "id": "2",
            "text": "It increases"
          },
          {
            "id": "3",
            "text": "It stays the same"
          },
          {
            "id": "4",
            "text": "It falls"
          }
        ],
        "correctOptionId": "4",
        "explanation": "The same nominal income buys fewer goods and services as prices rise."
      }
    ]
  },
  {
    "id": "ecology-basics",
    "title": "Ecosystems and Biodiversity",
    "topicId": "ecology",
    "questions": [
      {
        "id": "environment-1",
        "prompt": "Which organisms typically form the base of a terrestrial food chain?",
        "options": [
          {
            "id": "1",
            "text": "Herbivores"
          },
          {
            "id": "2",
            "text": "Carnivores"
          },
          {
            "id": "3",
            "text": "Green plants"
          },
          {
            "id": "4",
            "text": "Detritivores"
          }
        ],
        "correctOptionId": "3",
        "explanation": "Green plants are primary producers. They transform light energy into organic matter."
      },
      {
        "id": "environment-2",
        "prompt": "Which is an example of conserving a species in its natural habitat?",
        "options": [
          {
            "id": "1",
            "text": "A seed bank"
          },
          {
            "id": "2",
            "text": "A botanical garden outside the habitat"
          },
          {
            "id": "3",
            "text": "A captive breeding centre"
          },
          {
            "id": "4",
            "text": "A protected area"
          }
        ],
        "correctOptionId": "4",
        "explanation": "In situ conservation protects species in their natural habitats, including through protected areas."
      },
      {
        "id": "environment-3",
        "prompt": "What describes the increasing concentration of a persistent pollutant at higher levels of a food chain?",
        "options": [
          {
            "id": "1",
            "text": "Biomagnification"
          },
          {
            "id": "2",
            "text": "Ecological succession"
          },
          {
            "id": "3",
            "text": "Pollination"
          },
          {
            "id": "4",
            "text": "Erosion"
          }
        ],
        "correctOptionId": "1",
        "explanation": "Biomagnification is the increase in concentration as a pollutant moves up trophic levels."
      },
      {
        "id": "environment-4",
        "prompt": "What is a species called if it occurs naturally only in a particular geographic area?",
        "options": [
          {
            "id": "1",
            "text": "Invasive"
          },
          {
            "id": "2",
            "text": "Endemic"
          },
          {
            "id": "3",
            "text": "Domesticated"
          },
          {
            "id": "4",
            "text": "Cosmopolitan"
          }
        ],
        "correctOptionId": "2",
        "explanation": "An endemic species is native to and naturally restricted to a defined area."
      }
    ]
  },
  {
    "id": "human-biology-basics",
    "title": "Human Biology Basics",
    "topicId": "human-biology",
    "questions": [
      {
        "id": "science-1",
        "prompt": "Which molecule in red blood cells carries most of the oxygen in blood?",
        "options": [
          {
            "id": "1",
            "text": "Insulin"
          },
          {
            "id": "2",
            "text": "Haemoglobin"
          },
          {
            "id": "3",
            "text": "Starch"
          },
          {
            "id": "4",
            "text": "Cholesterol"
          }
        ],
        "correctOptionId": "2",
        "explanation": "Haemoglobin binds oxygen in the lungs and releases it in tissues."
      },
      {
        "id": "science-2",
        "prompt": "Which organs filter blood to produce urine?",
        "options": [
          {
            "id": "1",
            "text": "Kidneys"
          },
          {
            "id": "2",
            "text": "Lungs"
          },
          {
            "id": "3",
            "text": "Stomach"
          },
          {
            "id": "4",
            "text": "Pancreas"
          }
        ],
        "correctOptionId": "1",
        "explanation": "The kidneys filter blood, regulate water and salts, and excrete wastes in urine."
      },
      {
        "id": "science-3",
        "prompt": "Which cells are primarily responsible for making antibodies following vaccination?",
        "options": [
          {
            "id": "1",
            "text": "Red blood cells"
          },
          {
            "id": "2",
            "text": "Platelets"
          },
          {
            "id": "3",
            "text": "Neurons"
          },
          {
            "id": "4",
            "text": "B cells"
          }
        ],
        "correctOptionId": "4",
        "explanation": "Activated B cells can differentiate into plasma cells that secrete antibodies."
      },
      {
        "id": "science-4",
        "prompt": "What is the main function of insulin?",
        "options": [
          {
            "id": "1",
            "text": "Transporting oxygen"
          },
          {
            "id": "2",
            "text": "Breaking down fats in the intestine"
          },
          {
            "id": "3",
            "text": "Regulating blood glucose"
          },
          {
            "id": "4",
            "text": "Transmitting sound signals"
          }
        ],
        "correctOptionId": "3",
        "explanation": "Insulin helps cells take up glucose and helps lower blood glucose after a meal."
      }
    ]
  }
];
