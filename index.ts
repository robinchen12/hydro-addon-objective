import { Context, Logger, SettingModel } from 'hydrooj';

const logger = new Logger('objective-quiz');

/**
 * 客观题增强（objective）
 *
 * 需求来自四件事：
 *   1. 客观题（选择题/填空题）默认字号太小；
 *   2. 选项没边框、选中之后看不出区别；
 *   3. 交卷时如果还有题没作答，要提示一下；
 *   4. 开始作答后要有个倒计时，时间到自动交卷。
 *
 * 实现方式：
 *   - 样式与交互都在 public/objective/ 下（objective.css + objective.js），
 *     由本插件覆盖的 templates/partials/problem_description.html 引进来；
 *     这一层只在题目页用到，正好是客观题所在的地方，不用去动全站的 layout。
 *   - 选项是 ui-default 的 pages/problem_detail.page.tsx 动态生成的
 *     （label.radiobox 包着 input），所以脚本要监听 DOM 变化再补样式与逻辑。
 *
 * 与 uifont 的关系：选项字号用 rem，会跟着「个人偏好 → 整体字号」一起放大；
 * 没装 uifont 时按根字号 16px 渲染，也是 17px，比原来的 14px 大。
 */

export const DEFAULT_TIME_LIMIT = 30;

export async function apply(ctx: Context) {
    ctx.inject(['setting'], (c) => {
        c.setting.SystemSetting(
            SettingModel.Setting(
                'objective', 'objective.timeLimit', DEFAULT_TIME_LIMIT, 'number',
                '答题限时（分钟）',
                '学生「开始作答」后倒计时多少分钟，时间到自动交卷。填 0 关闭倒计时。'
                + '注意：比赛/作业里的题目不启用（那边有自己的时间）。',
            ),
        );
    });

    // 系统设置里这一组的标题（模板按 _(family) 取，family = objective）
    ctx.i18n.load('zh', {
        objective: '客观题',
    });

    logger.info('objective addon initialized');
}
