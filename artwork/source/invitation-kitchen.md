# Hako 邀请状态和菜谱插画

使用内置 image_gen 生成。透明插画使用 PNG 或 WebP，微信卡片使用 JPEG。下列提示词按原样保存。

首页的邀请信封和等待加入的纸飞机使用[分层 SVG](../../frontend/pages/index/space-art/)，由 [space-emblem.vue](../../frontend/pages/index/space-emblem.vue) 控制动效。配对后显示双燕 PNG 原图。信封 PNG 仍用于邀请海报。

## 邀请入口

[static/life/invite.png](../../frontend/static/life/invite.png)

Use case: stylized-concept. Transparent PNG for Hako WeChat miniapp's invite partner control. A single lovely open periwinkle-blue and creamy white invitation envelope, a warm coral folded note with a tiny gold star seal peeking from it, two little gold sparkle accents, simple soft matte 3D clay miniature with a gently tilted silhouette, clean diffused light. Compact readable at 42px on powder blue. No text, no hearts, no face, no backdrop, no frame, no typography, no hard cast shadow. Square, fill 90%, true alpha.

## 等待加入

[纸飞机原图](account/invited.png)

Use case: stylized-concept. Transparent PNG for the invitation-in-flight state of Hako, a Chinese couple app. A single charming folded powder-blue and ivory paper airplane flying up and right with a tiny coral triangular accent on its wing, one short curved golden contrail behind and two little gold glints. Friendly crisp silhouette, adorable matte soft 3D clay miniature, diffused warm light, centered, squat horizontal composition, readable at 55px. No text, no hearts, no faces, no border or ground, no other props, no cast shadow, true transparent background. Fill 90%.

## 微信邀请卡 · 一起买菜

[原图](account/invite-market.webp) · [微信分享封面](../cdn/v3/account/invite-market.jpg)

微信卡片和接收页共用 1402 × 1122 JPEG，按 5:4 展示。标题「想和你把日子过得有滋有味」由客户端显示。竖版[邀请海报](../../frontend/subpackages/account/poster.ts)用同一幅画和上面的信封绘制，邮戳、邀请码及有效期由画布生成。两张情侣插画都参考了[小屋前的情侣](account/invite-key.webp)。

Paint a NEW scene in the exact same illustrated series as the style reference. Keep the same adult couple, her short brown bob, red overalls and cream top, his fluffy black hair and simple periwinkle shirt, the rosy cheeks, dot eyes, quiet tender smiles, same calico kitten. Contemporary Chinese picture book, hand painted opaque gouache and crayon on paper with delicate pencil edges; broad, calm shapes, more graphic simplification and less noise than reference; no CGI. NO text, no letters, no logos, no borders, no keys. Be bold and legible at postcard scale. Landscape 5:4 full bleed. Outdoors, spring. On a winding path through a green meadow, the couple walks home from the farmers market. They are walking towards the viewer, each holding one handle of a shared small wicker shopping basket full of leafy vegetables, carrots and a red tomato between them. They glance at each other with an affectionate smile. Little calico kitten trotting at their feet. Warm ivory cottage with a cornflower blue tiled roof small in the middle distance on the left; large graphic creamy clouds in a light clear powder blue sky, one simple tree with fresh broad green leaves coming into frame from the right. A few tiny white daisies in the grass. Bright, fresh late afternoon with soft sunlight. Keep uncluttered, plenty of pale blue and light spring green. Medium wide shot, characters large and central, full bodies, basket at center. Do NOT repeat the sitting pose. The image feels like a love letter about the simple joy of buying groceries together.

## 配对成功与我们的空间 · 一起做饭

[原图](account/paired-dinner.webp) · [双人空间横幅](https://img.haioup.top/hako/ui/v3/account/paired-dinner.webp)

2:1 的 1774 × 887 WebP 原图。配对后，两个人在小屋里一起做晚饭。重新进入空间时保留同一幅画，设置过纪念日的用户可看到在一起的天数。

Paint a NEW scene in the exact same illustrated series as the style reference. Keep the same adult couple, her short brown bob, red overalls and cream top, his fluffy black hair and simple periwinkle shirt, the rosy cheeks, dot eyes, quiet tender smiles, same calico kitten. Contemporary Chinese picture book, hand painted opaque gouache and crayon on paper with delicate pencil edges; broad, calm shapes, more graphic simplification and less noise than reference; no CGI. NO text, no letters, no logos, no borders, no keys. Be bold and legible at postcard scale. Create a VERY WIDE, low panoramic landscape illustration, 2:1 aspect ratio, full bleed. We are INSIDE their cozy cream and sky blue kitchen at sunset. A quiet joyful shared moment: the couple stand side by side close together at the kitchen counter, cooking dinner together. Waist-up view. She is on the left holding a long wooden spoon, stirring a small red steaming soup pot centered between them; he is on the right, smiling lovingly at her, in powder blue shirt and deep blue apron, holding a little ivory bowl. A tiny calico kitten peeks above the counter edge on far right. Behind, warm ivory plaster wall, simple shelf with 3 blue and white ceramics, a window at left with a pastel apricot sunset and distant blue rooftops, tiny potted basil plant, yellow pendant lamp at right. Warm quiet butter yellow, sky blue and red. Large flat simple shapes, NOT cluttered. Keep both heads, pot and hands completely within the middle 70% height so safe for a very wide banner crop. The people should be unmistakably the same sweet couple as reference, turned to each other, in a new setting. No house exterior, no sitting by door, no frame.

## 首页 · 已配对入口

[static/life/together.png](../../frontend/static/life/together.png)

Use case: stylized-concept. Transparent PNG hero for Hako's paired couple state. Two adorable tiny plump swallows sitting cheek to cheek, one periwinkle blue one coral-peach, cream tummies, touching wings, happy closed eyes and tiny golden beaks. Two little gold sparkles. One compact horizontal symmetrical composition with a bold readable outline at 60px wide. Matte soft clay 3D miniature, high quality rounded shapes, gentle lighting. No text, no hearts, no frame, no props, no backdrop, no ground, no hard cast shadow. Fill frame with both birds entirely visible, true alpha.

## 烹饪小贴士

[subpackages/kitchen/static/chef-tip.png](../../frontend/subpackages/kitchen/static/chef-tip.png)

Use case: stylized-concept. Transparent PNG illustration for Hako Chinese recipe tips heading. One delightful miniature puffy ivory chef hat with a toasted apricot band and a small wooden spoon tucked diagonally behind the hat. Two tiny gold sparkle accents. Handmade matte clay 3D, soft diffused light, warm apricot edge shading. Simple bold silhouette legible at 40px on vanilla cream. No text, no face, no backdrop or hard cast shadow, no frame, no typography. Square, fill 90%, true alpha.
