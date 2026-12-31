import AppKit

// Never forward a provider key, even on a same-host redirect.
private final class RejectRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum DirectHTTPS {
    static func fetch(_ req: URLRequest, limit: Int = 1_048_576) async throws -> Data {
        guard req.url?.scheme == "https" else { throw Problem("This provider requires HTTPS.") }
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.httpShouldSetCookies = false
        config.timeoutIntervalForResource = req.timeoutInterval
        let session = URLSession(configuration: config, delegate: RejectRedirect(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        // Never surface URLSession errors. The request URL can contain a key.
        do {
            let (bytes, response) = try await session.bytes(for: req)
            guard let http = response as? HTTPURLResponse, http.url == req.url else {
                throw Problem("Unexpected provider response.")
            }
            guard http.statusCode == 200 else { throw Problem("The provider returned HTTP \(http.statusCode).") }
            guard http.expectedContentLength <= Int64(limit) else { throw Problem("Provider response too large.") }
            var data = Data()
            for try await byte in bytes {
                guard data.count < limit else { throw Problem("Provider response too large.") }
                data.append(byte)
            }
            return data
        } catch let p as Problem { throw p }
        catch { throw Problem("The request failed or timed out.") }
    }
}

@MainActor
final class MarketFeeds {
    private var equityKey: String?
    private var busy = false

    func key(_ action: String) throws -> Bool {
        switch action {
        case "set":
            let panel = NSAlert()
            panel.messageText = "Alpha Vantage key"
            panel.informativeText = "Jarv keeps the key in memory until you clear it or quit. Fetching equities sends the key and each selected symbol to Alpha Vantage."
            let input = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 310, height: 28))
            panel.accessoryView = input
            panel.addButton(withTitle: "Use this session")
            panel.addButton(withTitle: "Cancel")
            panel.window.initialFirstResponder = input
            if panel.runModal() == .alertFirstButtonReturn {
                let value = input.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
                guard value.range(of: #"\A[A-Za-z0-9_-]{4,160}\z"#, options: .regularExpression) != nil else {
                    throw Problem("Check the key you entered.")
                }
                equityKey = value
            }
        case "clear": equityKey = nil
        case "status": break
        default: throw Problem("Unknown key action.")
        }
        return equityKey != nil
    }

    func get(_ m: Payload) async throws -> Any {
        guard !busy else { throw Problem("Wait for the current data request to finish.") }
        busy = true
        defer { busy = false }
        let kind = try m.string("kind")
        let symbol = try m.string("symbol", limit: 12)
        let address: String
        switch kind {
        case "yield":
            guard symbol.range(of: #"\A20[0-9]{2}(0[1-9]|1[0-2])\z"#, options: .regularExpression) != nil
            else { throw Problem("Invalid month.") }
            address = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=\(symbol)"
        case "crypto":
            guard ["BTC-USD", "ETH-USD", "SOL-USD"].contains(symbol) else { throw Problem("Unsupported pair.") }
            address = "https://api.exchange.coinbase.com/products/\(symbol)/candles?granularity=86400"
        case "equity":
            guard symbol.range(of: #"\A[A-Z][A-Z0-9]{0,5}([.-][A-Z]{1,2})?\z"#, options: .regularExpression) != nil,
                  let key = equityKey else { throw Problem("Check the ticker and set a session key.") }
            address = "https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=\(symbol)&outputsize=compact&apikey=\(key)"
        default: throw Problem("Unknown market source.")
        }
        guard let url = URL(string: address) else { throw Problem("Invalid market request.") }
        var request = URLRequest(url: url, timeoutInterval: 25)
        request.setValue("Jarv-Market-Desk/1", forHTTPHeaderField: "User-Agent")
        let data = try await DirectHTTPS.fetch(request)
        switch kind {
        case "equity":
            // Some application-level errors contain credentials. Only bounded, parsed
            // closes from a matching US symbol may cross the bridge.
            guard let json = (try? JSONSerialization.jsonObject(with: data)) as? Payload,
                  let info = json["Meta Data"] as? Payload, info["2. Symbol"] as? String == symbol,
                  let zone = info["5. Time Zone"] as? String, ["US/Eastern", "America/New_York"].contains(zone),
                  let series = json["Time Series (Daily)"] as? [String: Payload],
                  !series.isEmpty, series.count <= 100 else {
                throw Problem("No matching US closes. Check the ticker, key and provider quota.")
            }
            return try series.map { (day, row) -> [Any] in
                guard day.range(of: #"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z"#, options: .regularExpression) != nil,
                      let raw = row["4. close"] as? String, let close = Double(raw), close.isFinite
                else { throw Problem("Invalid close.") }
                return [day, close]
            }
        case "crypto":
            guard let bars = try? JSONDecoder().decode([[Double]].self, from: data), bars.count <= 350
            else { throw Problem("Unexpected daily candle data.") }
            return bars
        default:
            guard let xml = String(data: data, encoding: .utf8) else { throw Problem("Expected UTF-8 XML.") }
            return xml
        }
    }
}
