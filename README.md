# 包装结构 CAD 工作台

在浏览器中输入外盒和瓶子尺寸，选择纸板坑型和内衬款式，即可预览展开刀模并导出 DXF。尺寸计算、预览和导出均在浏览器内完成。使用工作台无需配置服务端或 API 密钥。

[在线工作台](https://packaging-cad-trial.pages.dev) · [MIT 许可](LICENSE)

## 功能

- 输入毫米尺寸，支持长方体瓶与圆柱瓶、E 坑默认、E 坑特殊和 F 坑。
- 自动推荐内衬方案并支持手选款式，涵盖普通、半圆、挖孔、大扣位、双扣、单扣位＋半圆，以及下压、抬高等结构。
- 查看内衬及异端插舌外盒的 2D 展开图，支持缩放、平移、切换裁切线、压痕线和反折线。
- 单独下载所选方案的 DXF。默认 AutoCAD 2004（`AC1018`），另提供 R12（`AC1009`）兼容版本。
- 查看内衬尺寸、三个方向的间隙和刀线校验结果。刀模图供打样，请在正式投产前实物确认。

## 本地运行

需要 Node.js 22.12 或更新版本及 npm。在仓库根目录执行以下命令，打开终端显示的开发地址。

```sh
npm ci
npm run dev
```

预览生产构建时运行以下命令，默认地址为 `http://localhost:4173`。

```sh
npm run build
npm run preview
```

## 目录结构

| 路径 | 用途 |
| --- | --- |
| [src/main.tsx](src/main.tsx)、[src/components/](src/components/)、[src/workbench.css](src/workbench.css) | 页面入口、预览组件和样式 |
| [src/config/](src/config/) | 工艺参数、配合件和自动选款规则 |
| [src/fit.ts](src/fit.ts)、[src/design.ts](src/design.ts) | 尺寸换算、设计方案和校验入口 |
| [src/styles/](src/styles/) | 外盒、各内衬款式与组合的几何实现 |
| [src/geometry/](src/geometry/) | 刀线与压线、几何校验和 DXF 导出 |
| [tests/](tests/)、[scripts/](scripts/) | 批量回归、DXF 回读、样图和构建工具 |
| [public/licenses/](public/licenses/) | 第三方来源、版权和许可 |

## 维护工艺规则

[linerRules.ts](src/config/linerRules.ts) 记录以毫米为单位的内衬工艺参数、阈值、边界条件及验证状态。[selectLinerRules.ts](src/config/selectLinerRules.ts) 应用选款规则，各款式的出图实现位于 `src/styles/`。

修改一条几何规则时，记录确认日期、来源类别、相关实测尺寸或确认依据，并补上对应的批量断言。未经确认的工艺值保持「待确认」或「待打样复核」。参考图仅在本地核验，提交时使用可公开的来源描述。外盒行为、默认扣减和自动选款总规则遵循 [AGENTS.md](AGENTS.md)。

## 批量测试与 DXF 校验

```sh
npm test
node --import tsx --test tests/processBatch.test.ts
npm run build
```

`npm test` 包含批量测试。从程序生成的 DXF 中回读实体坐标、毫米单位、AC1018 表及块定义、模型空间宿主和句柄引用，并验证刀线闭合等规则。批量脚本可单独运行，报告会写入本地 `samples/`。这些测试只依赖仓库源码与 npm 依赖。

需要额外进行独立 DXF 回读或实图对账时，使用 Python 3 和 ezdxf。以下命令生成本地测试图，并对普通款样图执行独立回读。

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install ezdxf
node --import tsx tests/generate_samples.ts
python tests/compare_dxf.py 'samples/普通款-参考尺寸-测试图纸.dxf'
```

有对应原件时，可通过 `--reference` 对账。外盒对账另外传入 `--outer-reference`，孔板卡槽原件另外传入 `--shelf-reference`。六件对账按编号进行，参考图以 `01-*.dxf` 至 `06-*.dxf` 命名，导出图以 `01.dxf` 至 `06.dxf` 命名。

```sh
python tests/compare_dxf.py 'samples/普通款-参考尺寸-测试图纸.dxf' --reference fixtures-private/reference.dxf
python tests/compare_enterprise.py fixtures-private/references samples/downloads
```

缺少原件或导出图时，脚本会提示并跳过对应对账。文件齐全时会执行比较，有解析错误或差异时返回失败。

## 独立部署到 Cloudflare Pages

登录自己的 Cloudflare 账号，将示例项目名 `my-packaging-cad` 换成可用名称。首次创建项目时将生产分支设为 `main`，后续更新从构建和上传两步开始。

```sh
npx wrangler login
npx wrangler pages project create my-packaging-cad --production-branch main
npm run build
npx wrangler pages deploy dist --project-name my-packaging-cad --branch main
```

将构建的 `dist/` 上传到自己的 Pages 项目。页面底部显示本次构建的北京时间。操作细节见 [Cloudflare Pages 直接上传](https://developers.cloudflare.com/pages/get-started/direct-upload/)。

## 许可

项目以 [MIT](LICENSE) 协议发布。使用、修改和再分发时须保留版权与许可声明。第三方组件沿用各自的许可，原始工艺资料留在本地。 [第三方来源与许可](public/licenses/来源与许可.md)
