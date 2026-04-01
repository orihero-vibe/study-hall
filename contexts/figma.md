# Figma Design Context — StudyHall

## Connection
- Tool: Figma MCP (claude.ai built-in + figma-developer-mcp)
- File URL: https://www.figma.com/design/7lnRcQ0gU3IWdhJUra6lKh/StudyHall
- File Key: 7lnRcQ0gU3IWdhJUra6lKh

## Design Tokens (Extracted from Figma)

### Colors
```
Primary Blue:      #3366FF
Primary Blue Dark:  #2952CC  (pressed/active)
Background:        #F5F7FA  (light gray page bg)
Surface/Cards:     #FFFFFF
Section BG:        #D4E4FF  (light blue accent bg)
Splash Blue:       #3366FF  (splash/success screens full blue)
Text Primary:      #1A1A2E  (near-black headings)
Text Secondary:    #6B7280  (gray body/captions)
Text Tertiary:     #9CA3AF  (placeholder text)
Error/Red:         #EF4444
Success/Green:     #22C55E
Warning/Orange:    #F59E0B
Border:            #E5E7EB
Divider:           #F3F4F6
Chat Bubble Sent:  #3366FF  (blue, white text)
Chat Bubble Recv:  #F3F4F6  (light gray, dark text)
Tab Active:        #3366FF
Tab Inactive:      #9CA3AF
```

### Typography
```
Font Family:    System default (SF Pro on iOS, Roboto on Android)
H1:             28px / Bold / 34px line-height     (screen titles)
H2:             24px / Bold / 30px line-height     (section titles)
H3:             20px / SemiBold / 26px line-height (card titles)
Body:           16px / Regular / 24px line-height  (descriptions)
Body Small:     14px / Regular / 20px line-height  (list items)
Caption:        12px / Regular / 16px line-height  (timestamps, labels)
Button:         16px / SemiBold / 20px line-height (button text)
Tab Label:      10px / Medium / 14px line-height   (bottom tabs)
```

### Spacing Scale
```
xs:   4px
sm:   8px
md:   12px
lg:   16px
xl:   20px
2xl:  24px
3xl:  32px
4xl:  40px
```

### Border Radius
```
sm:    8px   (inputs, small cards)
md:    12px  (buttons, medium cards)
lg:    16px  (cards, modals)
xl:    20px  (large cards, bottom sheet)
pill:  9999px (chips, badges, avatars)
```

### Shadows
```
Card:     0px 2px 16px rgba(0, 0, 0, 0.06)
Elevated: 0px 24px 48px -12px rgba(13, 28, 46, 0.08)
```

## Screen → Node ID Map (Verified from Figma)

### Pages
| Page Name | Node ID |
|-----------|---------|
| Registration | 0:1 |
| UI Kit | 3:526 |
| Parent search screen | 47:2860 |
| Parent Profile View Edit | 71:1476 |
| Tutor profile view & update | 72:1484 |
| Booking flow | 74:3861 |
| Tutor Payouts | 223:44708 |
| Location Display | 259:1708 |
| Session messages | 285:6885 |
| Payment Processing | 287:8278 |
| Session management | 320:2083 |
| Session Execution | 439:12778 |

### Sections within Registration page (0:1)
| Section | Node ID |
|---------|---------|
| General onboarding (splash + welcome) | 5:9662 |
| Login | 15:3691 |
| Registration (sign up form) | 17:1855 |
| OTP Verification | 18:2538 |
| Add Student | 23:21072 |
| Account Setup (Tutor) | 30:1768 |
| Home Page (Parent) | 118:7197 |
| Home Page (alt) | 126:6233 |
| Onboarding (Tutor approved) | 514:14201 |

## Navigation Structure (from Figma)

### Parent Bottom Tabs
- Home (house icon)
- Find Tutor (search icon)
- Sessions (calendar icon)
- Menu (hamburger icon)

### Tutor Bottom Tabs
- Home (house icon)
- Sessions (calendar icon)
- Earnings (dollar icon)
- Menu (hamburger icon)

## Key Screen Patterns (from Figma)

### Auth Screens
- Splash: Full blue screen with StudyHall logo
- Welcome: Illustration + "Welcome to StudyHall" + "Get started" button
- Onboarding: 3 slides with progress bar, Skip button top-right
- Login/Register: Tab toggle (Log In / Sign Up), form fields below
- OTP: "Verify your Phone Number" + 6 digit input + numpad
- Success: Full blue screen + checkmark + message

### Parent Screens
- Home: Greeting + subject chips + upcoming session card + "Add student" prompt
- Find Tutor: Search bar + subject filter chips + tutor cards (photo, name, subjects, rate, "Book Session" button)
- Tutor Profile: Large photo + name + rate + rating + bio + subjects pricing + "Book Session" button
- Booking Flow: Student select → Subject select → Time slot (calendar + time grid) → Location select (cards with photos) → Summary → Payment
- Sessions: 3 tabs (Upcoming/Pending/Past) + session cards
- Session Detail: Tutor info + date/time/location + cost breakdown + status
- QR Code: Large QR + session info + countdown timer
- Messages: Chat bubbles (blue sent, gray received) + input bar

### Tutor Screens
- Profile Setup: Multi-step (Upload Photo → Subjects → Availability → Credentials → Final Look → Submitted)
- Home: Upcoming sessions list
- Earnings: Stats cards (Lessons Completed, Total Earned, Paid Out, Pending) + Recent Sessions
- QR Scanner: Camera viewfinder + "Enter code" fallback

### Shared Components
- PrimaryButton: Blue (#3366FF), white text, rounded (12px), full width
- SecondaryButton: White bg, blue border, blue text
- TextInput: Light border, 8-12px radius, label above
- SubjectChip: Pill shape, blue bg when selected, gray outline when not
- TutorCard: Photo + name + subjects + rate + availability badge + "Book Session"
- LocationCard: Photo + name + address + distance + capacity + "Select"
- SessionCard: Tutor photo + name + subject + date + status badge + price
- StatusBadge: Color-coded (green=confirmed, orange=pending, red=cancelled, blue=in_progress)
- BottomTabBar: 4 tabs with icons + labels
- BackButton: "< " chevron, top-left
- AvailabilityGrid: 7-day column grid with time blocks (blue = available)

## Component Library (from UI Kit 3:526)
- Social button (component set 3:6108)
- Input field (component set 3:6393)
- Popup/Modal (43:24625)
- Card (8:10364)
- Badge variants: Red (#FEE2E2), Yellow (#FEF3C7), Gray (#F5F6F9)
- Icons: Home, User, Search, Chat, Profile, Mail (Outline style)
