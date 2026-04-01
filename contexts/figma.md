# Figma Design Context — StudyHall

## Connection
- Tool: Figma MCP (connected in Claude Code via .mcp.json)
- File URL: https://www.figma.com/design/7lnRcQ0gU3IWdhJUra6lKh/StudyHall
- File Key: 7lnRcQ0gU3IWdhJUra6lKh

## How Agents Must Use This File

1. Read this file first to get the file key and node IDs
2. Call Figma MCP with `figma_get_file(file_key)` to get full file structure
3. Call `figma_get_node(file_key, node_id)` for a specific screen
4. Call `figma_get_images(file_key, [node_ids])` to get rendered images if needed
5. Extract all design tokens before writing any component code
6. NEVER implement a screen without a Figma reference

## Design Token Extraction (fill in after first Figma MCP call)

### Colors
```
Primary:     [extract from Figma]
Secondary:   [extract from Figma]
Background:  [extract from Figma]
Surface:     [extract from Figma]
Error:       [extract from Figma]
Success:     [extract from Figma]
Text Primary:   [extract from Figma]
Text Secondary: [extract from Figma]
```

### Typography
```
Font Family: [extract from Figma]
H1: size / weight / line-height
H2: size / weight / line-height
Body: size / weight / line-height
Caption: size / weight / line-height
Button: size / weight / line-height
```

### Spacing Scale
```
xs: [extract]
sm: [extract]
md: [extract]
lg: [extract]
xl: [extract]
```

### Border Radius
```
sm: [extract]
md: [extract]
lg: [extract]
pill: [extract]
```

## Screen → Node ID Map
Update these once you open the Figma file:

| Screen                   | Page       | Node ID       |
|--------------------------|------------|---------------|
| Account Type Selection   | Auth       | [node_id]     |
| Registration Form        | Auth       | [node_id]     |
| OTP Verification         | Auth       | [node_id]     |
| Pending Approval         | Auth       | [node_id]     |
| Login                    | Auth       | [node_id]     |
| Forgot Password          | Auth       | [node_id]     |
| Reset Password           | Auth       | [node_id]     |
| Parent Profile Setup     | Onboarding | [node_id]     |
| Add Student              | Onboarding | [node_id]     |
| Tutor Profile Setup      | Onboarding | [node_id]     |
| Availability Setup       | Onboarding | [node_id]     |
| Credential Upload        | Onboarding | [node_id]     |
| Tutor List / Search      | Parent     | [node_id]     |
| Tutor Profile Detail     | Parent     | [node_id]     |
| Student Select           | Booking    | [node_id]     |
| Subject Select           | Booking    | [node_id]     |
| Time Slot Select         | Booking    | [node_id]     |
| Location Select          | Booking    | [node_id]     |
| Location Detail          | Booking    | [node_id]     |
| Booking Summary          | Booking    | [node_id]     |
| Payment Confirm          | Booking    | [node_id]     |
| Pending Tutor Response   | Booking    | [node_id]     |
| Session List (Parent)    | Sessions   | [node_id]     |
| Session Detail (Parent)  | Sessions   | [node_id]     |
| QR Code View             | Sessions   | [node_id]     |
| Session List (Tutor)     | Sessions   | [node_id]     |
| Session Detail (Tutor)   | Sessions   | [node_id]     |
| QR Scanner               | Sessions   | [node_id]     |
| Check-in Success         | Sessions   | [node_id]     |
| Check-out Confirmation   | Sessions   | [node_id]     |
| Message Thread           | Messages   | [node_id]     |
| Conversation List        | Messages   | [node_id]     |
| Tutor Home               | Tutor      | [node_id]     |
| Availability Grid        | Tutor      | [node_id]     |
| Earnings Dashboard       | Tutor      | [node_id]     |
| Connect Bank Account     | Tutor      | [node_id]     |
| Profile View / Edit      | Shared     | [node_id]     |
| Admin Login              | Admin      | [node_id]     |
| Admin Dashboard          | Admin      | [node_id]     |
| Tutor Review Queue       | Admin      | [node_id]     |
| Tutor Detail (Admin)     | Admin      | [node_id]     |
| Document Viewer          | Admin      | [node_id]     |
| Location List            | Admin      | [node_id]     |
| Add / Edit Location      | Admin      | [node_id]     |
| Revenue Share Config     | Admin      | [node_id]     |
| User List                | Admin      | [node_id]     |
| User Detail              | Admin      | [node_id]     |
| Session Monitoring       | Admin      | [node_id]     |
| Session Detail (Admin)   | Admin      | [node_id]     |
| Platform Settings        | Admin      | [node_id]     |

## Component Library (fill after Figma MCP call)
List reusable components found in Figma that agents should recognize and reuse:

- PrimaryButton
- SecondaryButton
- TextInput
- PhoneInput
- OTPInput
- SubjectChip
- TutorCard
- LocationCard
- SessionCard
- StatusBadge
- VerificationBadge
- AvailabilityGrid
- CostBreakdown
- [add more as found in Figma]
