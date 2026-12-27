// Danh sách lệnh để gợi ý khi gõ. Chỉ gồm những lệnh PineTS hỗ trợ.
//
// Mỗi dòng một lệnh:  tên(tham_số, tham_số_tùy_chọn?) | mô tả
//   - Có ngoặc là hàm, không có ngoặc là biến hoặc hằng số.
//   - Thứ tự dòng là thứ tự hiện trong danh sách, nên đặt lệnh hay dùng lên trước.
//   - Tham số có dấu ? không bắt buộc, nên không tự điền vào code.

/** Lệnh đứng sau dấu chấm, theo tên đứng trước: `ta.` → `ema`, `rsi`… */
export const MEMBERS: Record<string, string> = {
  ta: `
    sma(source, length) | Simple moving average
    ema(source, length) | Exponential moving average
    rma(source, length) | Moving average used in RSI and ATR
    wma(source, length) | Weighted moving average
    hma(source, length) | Hull moving average
    vwma(source, length) | Volume-weighted moving average
    swma(source) | Symmetrically weighted 4-bar moving average
    alma(series, length, offset, sigma, floor?) | Arnaud Legoux moving average
    linreg(source, length, offset) | Linear regression curve
    vwap(source, anchor?, stdev_mult?) | Volume-weighted average price
    rsi(source, length) | Relative strength index, from 0 to 100
    macd(source, fastlen, slowlen, siglen) | Returns [macd, signal, histogram]
    stoch(source, high, low, length) | Stochastic %K
    cci(source, length) | Commodity channel index
    mfi(series, length) | Money flow index
    mom(source, length) | Momentum: current value minus the value length bars ago
    roc(source, length) | Rate of change, in %
    tsi(source, short_length, long_length) | True strength index
    cmo(series, length) | Chande momentum oscillator
    cog(source, length) | Center of gravity
    rci(source, length) | Rank correlation index
    wpr(length) | Williams %R
    atr(length) | Average true range
    tr(handle_na?) | True range of the bar
    bb(series, length, mult) | Bollinger Bands, returns [middle, upper, lower]
    bbw(series, length, mult) | Bollinger Bands width
    kc(series, length, mult, useTrueRange?) | Keltner channels, returns [middle, upper, lower]
    kcw(series, length, mult, useTrueRange?) | Keltner channels width
    supertrend(factor, atrPeriod) | Returns [value, direction]; direction < 0 means an uptrend
    sar(start, inc, max) | Parabolic SAR
    dmi(diLength, adxSmoothing) | Returns [+DI, -DI, ADX]
    crossover(source1, source2) | True when source1 crosses over source2
    crossunder(source1, source2) | True when source1 crosses under source2
    cross(source1, source2) | True when the two series cross
    highest(source, length) | Highest value over length bars
    lowest(source, length) | Lowest value over length bars
    highestbars(source, length) | Offset to the highest bar
    lowestbars(source, length) | Offset to the lowest bar
    pivothigh(source, leftbars, rightbars) | Pivot high, na if there is none
    pivotlow(source, leftbars, rightbars) | Pivot low, na if there is none
    pivot_point_levels(type, anchor, developing?) | Array of pivot levels
    change(source, length?) | Difference from the value length bars ago
    rising(source, length) | True when rising for length bars in a row
    falling(source, length) | True when falling for length bars in a row
    barssince(condition) | Bars since the condition was last true
    valuewhen(condition, source, occurrence) | Value at the occurrence-th most recent time the condition was true
    cum(source) | Cumulative sum
    stdev(source, length, biased?) | Standard deviation
    variance(source, length, biased?) | Variance
    dev(source, length) | Deviation from the mean
    correlation(source1, source2, length) | Correlation coefficient
    median(source, length) | Median
    mode(source, length) | Most frequent value
    range(source, length) | Difference between the highest and lowest values
    max(source) | All-time high of the loaded data
    min(source) | All-time low of the loaded data
    percentrank(source, length) | Percent rank
    percentile_linear_interpolation(source, length, percentage) | Percentile, linear interpolation
    percentile_nearest_rank(source, length, percentage) | Percentile, nearest rank
    obv | On-balance volume
    accdist | Accumulation / distribution
    pvt | Price-volume trend
    nvi | Negative volume index
    pvi | Positive volume index
    iii | Intraday intensity index
    wad | Williams accumulation / distribution
    wvad | Williams variable accumulation / distribution
  `,

  strategy: `
    entry(id, direction, qty?, limit?, stop?, oca_name?, oca_type?, comment?, alert_message?, disable_alert?) | Enter a position; reverses an opposite one automatically
    exit(id, from_entry?, qty?, qty_percent?, profit?, limit?, loss?, stop?, trail_price?, trail_points?, trail_offset?, oca_name?, comment?) | Set take profit, stop loss or trailing stop
    close(id, comment?, qty?, qty_percent?, alert_message?, immediately?) | Close the entries with this id
    close_all(comment?, alert_message?, immediately?) | Close the whole position
    order(id, direction, qty?, limit?, stop?, oca_name?, oca_type?, comment?) | Place a raw order, without automatic reversal
    cancel(id) | Cancel pending orders with this id
    cancel_all() | Cancel all pending orders
    long | Long direction
    short | Short direction
    position_size | Current position size: > 0 is long, < 0 is short
    position_avg_price | Average entry price
    position_entry_name | Id of the entry that opened the position
    equity | Current equity
    initial_capital | Initial capital
    netprofit | Net profit
    netprofit_percent | Net profit, in %
    openprofit | Profit/loss of the open position
    openprofit_percent | Open profit/loss, in %
    grossprofit | Gross profit
    grossprofit_percent | Gross profit, in %
    grossloss | Gross loss
    grossloss_percent | Gross loss, in %
    wintrades | Number of winning trades
    losstrades | Number of losing trades
    eventrades | Number of break-even trades
    closedtrades | Number of closed trades; type a dot to inspect each trade
    opentrades | Number of open trades; type a dot to inspect each trade
    avg_trade | Average profit/loss per trade
    avg_trade_percent | Average profit/loss per trade, in %
    avg_winning_trade | Average profit of winning trades
    avg_winning_trade_percent | Average profit of winning trades, in %
    avg_losing_trade | Average loss of losing trades
    avg_losing_trade_percent | Average loss of losing trades, in %
    max_drawdown | Maximum equity drawdown
    max_drawdown_percent | Maximum drawdown, in %
    max_runup | Maximum equity run-up
    max_runup_percent | Maximum run-up, in %
    max_contracts_held_all | Largest position size ever held
    max_contracts_held_long | Largest long position ever held
    max_contracts_held_short | Largest short position ever held
    margin_liquidation_price | Liquidation price
    account_currency | Account currency
    cash | default_qty_type: size as a cash amount
    fixed | default_qty_type: fixed size
    percent_of_equity | default_qty_type: percent of equity
    default_entry_qty(fill_price) | Default order size at this price
    convert_to_account(value) | Convert to the account currency
    convert_to_symbol(value) | Convert to the symbol currency
  `,
  "strategy.closedtrades": `
    profit(trade_num) | Profit/loss of the trade
    profit_percent(trade_num) | Profit/loss of the trade, in %
    entry_price(trade_num) | Entry price
    exit_price(trade_num) | Exit price
    entry_time(trade_num) | Entry time
    exit_time(trade_num) | Exit time
    entry_bar_index(trade_num) | Entry bar
    exit_bar_index(trade_num) | Exit bar
    entry_id(trade_num) | Entry order id
    exit_id(trade_num) | Exit order id
    entry_comment(trade_num) | Entry comment
    exit_comment(trade_num) | Exit comment
    size(trade_num) | Size, negative for short trades
    commission(trade_num) | Commission
    max_drawdown(trade_num) | Largest loss while the trade was open
    max_drawdown_percent(trade_num)
    max_runup(trade_num) | Largest profit while the trade was open
    max_runup_percent(trade_num)
  `,
  "strategy.opentrades": `
    profit(trade_num) | Profit/loss of the trade
    profit_percent(trade_num) | Profit/loss of the trade, in %
    entry_price(trade_num) | Entry price
    entry_time(trade_num) | Entry time
    entry_bar_index(trade_num) | Entry bar
    entry_id(trade_num) | Entry order id
    entry_comment(trade_num) | Entry comment
    size(trade_num) | Size, negative for short trades
    commission(trade_num) | Commission
    max_drawdown(trade_num) | Largest loss while the trade was open
    max_drawdown_percent(trade_num)
    max_runup(trade_num) | Largest profit while the trade was open
    max_runup_percent(trade_num)
  `,
  "strategy.risk": `
    allow_entry_in(value) | Allow entries in one direction only
    max_drawdown(value, type, alert_message?) | Stop trading when the drawdown limit is exceeded
    max_intraday_loss(value, type, alert_message?) | Limit the intraday loss
    max_intraday_filled_orders(count, alert_message?) | Limit the orders filled per day
    max_cons_loss_days(count, alert_message?) | Limit consecutive losing days
    max_position_size(contracts) | Limit the position size
  `,
  "strategy.commission": `
    percent | Commission as a percentage
    cash_per_order | Fixed commission per order
    cash_per_contract | Fixed commission per unit
  `,
  "strategy.direction": `
    all
    long
    short
  `,
  "strategy.oca": `
    cancel
    reduce
    none
  `,

  input: `
    int(defval, title?, minval?, maxval?, step?, tooltip?, inline?, group?) | Integer input
    float(defval, title?, minval?, maxval?, step?, tooltip?, inline?, group?) | Float input
    bool(defval, title?, tooltip?, inline?, group?) | On/off input
    string(defval, title?, options?, tooltip?, inline?, group?) | Text input, or a dropdown when options are given
    source(defval, title?, tooltip?, inline?, group?) | Price source selector: close, hl2…
    color(defval, title?, tooltip?, inline?, group?) | Color picker
    timeframe(defval, title?, options?, tooltip?, inline?, group?) | Timeframe selector
    symbol(defval, title?, tooltip?, inline?, group?) | Symbol selector
    session(defval, title?, options?, tooltip?, inline?, group?) | Session selector
    time(defval, title?, tooltip?, inline?, group?) | Date and time picker
    price(defval, title?, tooltip?, inline?, group?) | Price level picker
    text_area(defval, title?, tooltip?, group?) | Multiline text input
    enum(defval, title?, options?, tooltip?, inline?, group?) | Enum value selector
  `,

  math: `
    abs(number) | Absolute value
    max(number0, number1) | Largest number
    min(number0, number1) | Smallest number
    avg(number0, number1) | Average of the numbers
    sum(source, length) | Sum of the last length bars
    round(number, precision?) | Round
    round_to_mintick(number) | Round to the symbol's tick size
    floor(number) | Round down
    ceil(number) | Round up
    pow(base, exponent) | Power
    sqrt(number) | Square root
    exp(number) | e raised to the power of number
    log(number) | Natural logarithm
    log10(number) | Base-10 logarithm
    sign(number) | Sign: -1, 0 or 1
    random(min?, max?, seed?) | Random number
    sin(angle)
    cos(angle)
    tan(angle)
    asin(angle)
    acos(angle)
    atan(angle)
    todegrees(radians) | Radians to degrees
    toradians(degrees) | Degrees to radians
    pi
    e
    phi | Golden ratio
    rphi | Golden ratio conjugate
  `,

  request: `
    security(symbol, timeframe, expression, gaps?, lookahead?, ignore_invalid_symbol?, currency?, calc_bars_count?) | Request data from another symbol or timeframe
    security_lower_tf(symbol, timeframe, expression, ignore_invalid_symbol?, currency?) | Request lower timeframe data, returns an array
    currency_rate(from, to, ignore_invalid_currency?) | Exchange rate between two currencies
  `,

  str: `
    tostring(value, format?) | Convert to string
    tonumber(string) | Convert string to number
    format(formatString, arg0) | Insert values into a template: "Price {0}"
    format_time(time, format?, timezone?) | Format a time as a string
    length(string) | Number of characters
    contains(source, str) | Whether it contains the substring
    startswith(source, str) | Whether it starts with the substring
    endswith(source, str) | Whether it ends with the substring
    pos(source, str) | Position of the substring
    substring(source, begin_pos, end_pos?) | Extract a substring
    replace(source, target, replacement, occurrence?) | Replace one occurrence
    replace_all(source, target, replacement) | Replace all occurrences
    split(string, separator) | Split into an array
    match(source, regex) | Search with a regular expression
    repeat(source, repeat, separator?) | Repeat the string
    lower(source) | Lowercase
    upper(source) | Uppercase
    trim(source) | Trim surrounding whitespace
  `,

  array: `
    new_float(size?, initial_value?) | Float array
    new_int(size?, initial_value?) | Integer array
    new_bool(size?, initial_value?)
    new_string(size?, initial_value?)
    new_color(size?, initial_value?)
    new_line(size?, initial_value?)
    new_label(size?, initial_value?)
    new_box(size?, initial_value?)
    new_table(size?, initial_value?)
    new_linefill(size?, initial_value?)
    from(arg0) | Create an array from values
    get(id, index) | Get an element
    set(id, index, value) | Set an element
    push(id, value) | Append to the end
    pop(id) | Remove and return the last element
    unshift(id, value) | Insert at the start
    shift(id) | Remove and return the first element
    insert(id, index, value) | Insert at a position
    remove(id, index) | Remove an element
    clear(id) | Remove everything
    size(id) | Number of elements
    first(id) | First element
    last(id) | Last element
    includes(id, value) | Whether it contains the value
    indexof(id, value) | First position of the value
    lastindexof(id, value) | Last position of the value
    binary_search(id, val)
    binary_search_leftmost(id, val)
    binary_search_rightmost(id, val)
    avg(id) | Average
    sum(id) | Sum
    max(id, nth?) | Largest
    min(id, nth?) | Smallest
    median(id) | Median
    mode(id) | Most frequent value
    range(id) | Largest minus smallest
    stdev(id, biased?) | Standard deviation
    variance(id, biased?) | Variance
    covariance(id1, id2, biased?) | Covariance
    standardize(id)
    percentrank(id, index)
    percentile_linear_interpolation(id, percentage)
    percentile_nearest_rank(id, percentage)
    abs(id)
    sort(id, order?) | Sort in place
    sort_indices(id, order?) | Indices in sorted order
    reverse(id) | Reverse
    slice(id, index_from, index_to) | Take a slice
    concat(id1, id2) | Concatenate two arrays
    copy(id) | Create a copy
    join(id, separator?) | Join into a string
    fill(id, value, index_from?, index_to?) | Fill with a value
    every(id) | True if every element is true
    some(id) | True if any element is true
  `,

  map: `
    put(id, key, value) | Add or overwrite
    get(id, key) | Get a value
    contains(id, key) | Whether the key exists
    remove(id, key) | Remove a key
    keys(id) | Array of keys
    values(id) | Array of values
    size(id) | Number of elements
    put_all(id, id2) | Copy from another map
    copy(id) | Create a copy
    clear(id) | Remove everything
  `,

  matrix: `
    get(id, row, column) | Get an element
    set(id, row, column, value) | Set an element
    rows(id) | Number of rows
    columns(id) | Number of columns
    elements_count(id) | Number of elements
    row(id, row) | Get a row
    col(id, column) | Get a column
    add_row(id, row?, array_id?) | Add a row
    add_col(id, column?, array_id?) | Add a column
    remove_row(id, row?) | Remove a row
    remove_col(id, column?) | Remove a column
    swap_rows(id, row1, row2)
    swap_columns(id, column1, column2)
    fill(id, value) | Fill with a value
    copy(id) | Create a copy
    submatrix(id, from_row?, to_row?, from_column?, to_column?)
    reshape(id, rows, columns)
    concat(id1, id2)
    transpose(id) | Transpose
    mult(id1, id2) | Multiply
    sum(id1, id2) | Add
    diff(id1, id2) | Subtract
    pow(id, power) | Power
    det(id) | Determinant
    inv(id) | Inverse
    pinv(id) | Pseudoinverse
    rank(id) | Rank
    trace(id) | Trace
    kron(id1, id2)
    eigenvalues(id)
    eigenvectors(id)
    avg(id)
    max(id)
    min(id)
    median(id)
    mode(id)
    sort(id, column?, order?)
    reverse(id)
    is_square(id)
    is_zero(id)
    is_binary(id)
    is_identity(id)
    is_diagonal(id)
    is_antidiagonal(id)
    is_symmetric(id)
    is_antisymmetric(id)
    is_triangular(id)
    is_stochastic(id)
  `,

  color: `
    new(color, transp) | Color with transparency, from 0 to 100
    rgb(red, green, blue, transp?) | Color from three 0–255 values
    from_gradient(value, bottom_value, top_value, bottom_color, top_color) | Gradient color based on a value
    r(color)
    g(color)
    b(color)
    t(color) | Transparency
    red
    green
    blue
    orange
    yellow
    purple
    white
    black
    gray
    silver
    aqua
    teal
    lime
    navy
    maroon
    olive
    fuchsia
  `,

  log: `
    info(message) | Log a message to the Console tab
    warning(message) | Log a warning to the Console tab
    error(message) | Log an error to the Console tab; the script keeps running
  `,
  runtime: `
    error(message) | Raise an error and stop the script
  `,

  label: `
    new(x, y, text?, xloc?, yloc?, color?, style?, textcolor?, size?, textalign?, tooltip?) | Create a label on the chart
    delete(id) | Delete a label
    copy(id)
    set_x(id, x)
    set_y(id, y)
    set_xy(id, x, y)
    set_text(id, text)
    set_color(id, color)
    set_textcolor(id, textcolor)
    set_size(id, size)
    set_style(id, style)
    set_textalign(id, textalign)
    set_tooltip(id, tooltip)
    set_xloc(id, x, xloc)
    set_yloc(id, yloc)
    get_x(id)
    get_y(id)
    get_text(id)
    all
    style_label_up
    style_label_down
    style_label_left
    style_label_right
    style_label_center
    style_label_lower_left
    style_label_lower_right
    style_label_upper_left
    style_label_upper_right
    style_arrowup
    style_arrowdown
    style_triangleup
    style_triangledown
    style_circle
    style_square
    style_diamond
    style_flag
    style_cross
    style_xcross
    style_text_outline
    style_none
  `,
  line: `
    new(x1, y1, x2, y2, xloc?, extend?, color?, style?, width?) | Draw a line
    delete(id) | Delete a line
    copy(id)
    set_x1(id, x)
    set_y1(id, y)
    set_x2(id, x)
    set_y2(id, y)
    set_xy1(id, x, y)
    set_xy2(id, x, y)
    set_color(id, color)
    set_width(id, width)
    set_style(id, style)
    set_extend(id, extend)
    set_xloc(id, x1, x2, xloc)
    get_x1(id)
    get_y1(id)
    get_x2(id)
    get_y2(id)
    get_price(id, x) | Price of the line at bar x
    all
    style_solid
    style_dashed
    style_dotted
    style_arrow_left
    style_arrow_right
    style_arrow_both
  `,
  box: `
    new(left, top, right, bottom, border_color?, border_width?, border_style?, extend?, xloc?, bgcolor?, text?, text_size?, text_color?) | Draw a box
    delete(id) | Delete a box
    copy(id)
    set_left(id, left)
    set_right(id, right)
    set_top(id, top)
    set_bottom(id, bottom)
    set_lefttop(id, left, top)
    set_rightbottom(id, right, bottom)
    set_bgcolor(id, color)
    set_border_color(id, color)
    set_border_width(id, width)
    set_border_style(id, style)
    set_extend(id, extend)
    set_text(id, text)
    set_text_color(id, text_color)
    set_text_size(id, text_size)
    set_text_halign(id, text_halign)
    set_text_valign(id, text_valign)
    get_left(id)
    get_right(id)
    get_top(id)
    get_bottom(id)
    all
  `,
  linefill: `
    new(line1, line2, color) | Fill the area between two lines
    set_color(id, color)
    get_line1(id)
    get_line2(id)
    delete(id)
    all
  `,
  polyline: `
    new(points, curved?, closed?, xloc?, line_color?, fill_color?, line_style?, line_width?) | Draw a polyline
    delete(id)
    all
  `,
  table: `
    new(position, columns, rows, bgcolor?, frame_color?, frame_width?, border_color?, border_width?) | Create a table on the chart
    cell(table_id, column, row, text?, width?, height?, text_color?, text_halign?, text_valign?, text_size?, bgcolor?, tooltip?) | Write the content of a cell
    cell_set_text(table_id, column, row, text)
    cell_set_text_color(table_id, column, row, text_color)
    cell_set_text_size(table_id, column, row, text_size)
    cell_set_bgcolor(table_id, column, row, bgcolor)
    cell_set_tooltip(table_id, column, row, tooltip)
    cell_set_width(table_id, column, row, width)
    cell_set_height(table_id, column, row, height)
    cell_set_text_halign(table_id, column, row, text_halign)
    cell_set_text_valign(table_id, column, row, text_valign)
    merge_cells(table_id, start_column, start_row, end_column, end_row) | Merge cells
    clear(table_id, start_column, start_row, end_column?, end_row?) | Clear cell contents
    delete(table_id) | Delete a table
    set_position(table_id, position)
    set_bgcolor(table_id, bgcolor)
    set_border_color(table_id, border_color)
    set_border_width(table_id, border_width)
    set_frame_color(table_id, frame_color)
    set_frame_width(table_id, frame_width)
    all
  `,

  ticker: `
    new(prefix, ticker, session?, adjustment?) | Build a full ticker id
    modify(tickerid, session?, adjustment?)
    standard(symbol?) | Ticker with standard candles
    heikinashi(symbol) | Ticker with Heikin Ashi candles
    renko(symbol, style, param)
    inherit(from_tickerid, symbol)
  `,
  timeframe: `
    change(timeframe) | True when a new bar of this timeframe starts
    in_seconds(timeframe?) | Timeframe length in seconds
    from_seconds(seconds) | Convert seconds to a timeframe
    period | Chart timeframe, e.g. "60"
    main_period
    multiplier
    isintraday
    isminutes
    isseconds
    isdaily
    isweekly
    ismonthly
    isdwm
  `,
  barstate: `
    islast | Last bar
    isconfirmed | Closed bar
    isrealtime | Bar in progress
    ishistory | Historical bar
    isfirst | First bar
    isnew | First update of the bar
    islastconfirmedhistory | Last closed bar before the one in progress
  `,
  session: `
    ismarket | In the regular session
    ispremarket
    ispostmarket
    isfirstbar | First bar of the session
    islastbar | Last bar of the session
    isfirstbar_regular
    islastbar_regular
    regular
    extended
  `,
  syminfo: `
    ticker | Ticker without the exchange
    tickerid | Full ticker including the exchange
    prefix | Exchange name
    description | Symbol description
    type | Asset type
    currency | Price currency
    basecurrency | Base currency, e.g. BTC
    mintick | Minimum price tick
    timezone | Exchange time zone
    session | Session type
  `,
  chart: `
    bg_color | Chart background color
    fg_color | Text color readable on the chart background
    left_visible_bar_time | Time of the leftmost visible bar
    right_visible_bar_time | Time of the rightmost visible bar
    is_standard
    is_heikinashi
    is_renko
    is_kagi
    is_linebreak
    is_pnf
    is_range
  `,
  "chart.point": `
    new(time, index, price)
    from_index(index, price)
    from_time(time, price)
    now(price?)
    copy(id)
  `,

  plot: `
    style_line
    style_linebr | Line, broken at na
    style_stepline
    style_stepline_diamond
    style_steplinebr
    style_histogram
    style_columns
    style_area
    style_areabr
    style_circles
    style_cross
    linestyle_solid
    linestyle_dashed
    linestyle_dotted
  `,
  hline: `
    style_solid
    style_dashed
    style_dotted
  `,
  shape: `
    triangleup
    triangledown
    arrowup
    arrowdown
    labelup
    labeldown
    circle
    cross
    xcross
    diamond
    square
    flag
  `,
  location: `
    abovebar | Above the bar
    belowbar | Below the bar
    top
    bottom
    absolute | At the exact value passed in
  `,
  size: `
    auto
    tiny
    small
    normal
    large
    huge
  `,
  position: `
    top_left
    top_center
    top_right
    middle_left
    middle_center
    middle_right
    bottom_left
    bottom_center
    bottom_right
  `,
  display: `
    all
    none
    pane
    data_window
    price_scale
    status_line
  `,
  format: `
    inherit
    price
    volume
    percent
    mintick
  `,
  text: `
    align_left
    align_center
    align_right
    align_top
    align_bottom
    wrap_auto
    wrap_none
    format_none
    format_bold
    format_italic
  `,
  extend: `
    none
    left
    right
    both
  `,
  xloc: `
    bar_index
    bar_time
  `,
  yloc: `
    price
    abovebar
    belowbar
  `,
  scale: `
    left
    right
    none
  `,
  order: `
    ascending
    descending
  `,
  barmerge: `
    gaps_off
    gaps_on
    lookahead_off
    lookahead_on | Caution: may look ahead into the future
  `,
  alert: `
    freq_once_per_bar
    freq_once_per_bar_close
    freq_all
  `,
  dayofweek: `
    monday
    tuesday
    wednesday
    thursday
    friday
    saturday
    sunday
  `,
  font: `
    family_default
    family_monospace
  `,
  currency: `
    USD
    USDT
    EUR
    GBP
    JPY
    VND
    BTC
    ETH
    AUD
    CAD
    CHF
    CNY
    HKD
    KRW
    SGD
    THB
    INR
    NONE
  `,
};

/** Lệnh đứng một mình. */
export const GLOBALS = `
  indicator(title, shorttitle?, overlay?, format?, precision?, scale?, max_bars_back?, max_lines_count?, max_labels_count?, max_boxes_count?) | Declare the script as an indicator
  strategy(title, shorttitle?, overlay?, initial_capital?, default_qty_type?, default_qty_value?, pyramiding?, commission_type?, commission_value?, slippage?, process_orders_on_close?, calc_on_every_tick?) | Declare the script as a strategy, with backtesting
  plot(series, title?, color?, linewidth?, style?, trackprice?, histbase?, offset?, join?, show_last?, display?) | Plot a line
  plotshape(series, title?, style?, location?, color?, offset?, text?, textcolor?, size?, show_last?, display?) | Plot a shape on bars where the condition is true
  plotchar(series, title?, char?, location?, color?, offset?, text?, textcolor?, size?, show_last?, display?) | Plot a character on bars where the condition is true
  plotarrow(series, title?, colorup?, colordown?, offset?, minheight?, maxheight?) | Plot arrows sized by magnitude
  plotbar(open, high, low, close, title?, color?) | Plot OHLC bars
  plotcandle(open, high, low, close, title?, color?, wickcolor?, bordercolor?) | Plot candles
  hline(price, title?, color?, linestyle?, linewidth?) | Fixed horizontal line
  fill(plot1, plot2, color?, title?) | Fill the area between two plots
  bgcolor(color, offset?, title?) | Color the background per bar
  barcolor(color, offset?, title?) | Change the bar color
  alert(message, freq?) | Trigger an alert
  alertcondition(condition, title?, message?) | Declare an alert condition
  input(defval, title?, tooltip?, inline?, group?) | Input with an auto-detected type
  na(x) | True when x has no value
  nz(source, replacement?) | Replace na with 0 or another value
  fixnan(source) | Replace na with the last known value
  timestamp(year, month, day, hour?, minute?, second?) | Create a timestamp
  int(x) | Convert to integer
  float(x) | Convert to float
  open | Open price
  high | High price
  low | Low price
  close | Close price
  volume | Volume
  hl2 | (high + low) / 2
  hlc3 | (high + low + close) / 3
  ohlc4 | (open + high + low + close) / 4
  hlcc4 | (high + low + close + close) / 4
  time | Bar open time
  time_close | Bar close time
  timenow | Current time
  bar_index | Bar index, starting at 0
  last_bar_index | Index of the last bar
  last_bar_time | Time of the last bar
  year
  month
  weekofyear
  dayofmonth
  dayofweek
  hour
  minute
  second
  true
  false
`;

export const KEYWORDS =
  "if else for while switch var varip and or not to by in break continue import export method type enum int float bool string color".split(
    " ",
  );
