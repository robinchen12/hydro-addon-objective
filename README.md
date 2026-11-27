# 客观题增强

> objective 0.2.0 · HydroOJ 插件

新版自研插件：客观题增强。选项卡片化 + 字号放大（14px → 17px）+ 选中加深（蓝框/淡蓝底/加粗/外发光）；交卷前提示还有哪几题没作答；开始作答后倒计时、时间到自动交卷（系统设置里可配分钟数，比赛/作业里不启用）。

## 演示视频

> [观看中文配音介绍视频](https://github.com/robinchen12/hydro-addon-objective/releases/tag/video)（1280×720，约 1 分钟）

## 功能

- 选项卡片化 + 字号放大（14px → 17px）+ 选中加深（蓝框/淡蓝底/加粗/外发光）
- 交卷前提示还有哪几题没作答
- 开始作答后倒计时、时间到自动交卷（系统设置里可配分钟数，比赛/作业里不启用）

## 路由

题目详情页（覆盖 `partials/problem_description.html`）；系统设置 → 客观题

## 安装

```bash
# 1. 放进 Hydro 的 addons 目录
git clone https://github.com/robinchen12/hydro-addon-objective.git /root/.hydro/addons/objective

# 2. 登记到 /root/.hydro/addon.json 的 addons 数组
#    形如 "/root/.hydro/addons/objective"

# 3. 重启
pm2 restart hydrooj
```

## 配置

安装后在「控制面板 → 系统设置」中搜索 `objective` 对应的配置项。部分插件需要先安装同站点的其他插件（如宠物/课程依赖硬币系统），请按「功能」一节说明准备。

## 兼容

- HydroOJ 5.x Community
- Node.js 18+

## License

MIT，详见 [LICENSE](./LICENSE)
