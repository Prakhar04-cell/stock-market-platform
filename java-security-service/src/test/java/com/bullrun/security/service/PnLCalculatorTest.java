package com.bullrun.security.service;

import com.bullrun.security.dto.PnLReportDto;
import com.bullrun.security.model.Holding;
import com.bullrun.security.model.MarketPrice;
import com.bullrun.security.model.Order;
import com.bullrun.security.model.OrderExecution;
import com.bullrun.security.model.Stock;
import com.bullrun.security.repository.HoldingRepository;
import com.bullrun.security.repository.MarketPriceRepository;
import com.bullrun.security.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("PnLCalculator Unit & MARKET Order Edge Case Tests")
class PnLCalculatorTest {

    @Mock
    private HoldingRepository holdingRepository;

    @Mock
    private OrderRepository orderRepository;

    @Mock
    private MarketPriceRepository marketPriceRepository;

    private PnLCalculator pnLCalculator;

    @BeforeEach
    void setUp() {
        pnLCalculator = new PnLCalculator(holdingRepository, orderRepository, marketPriceRepository);
    }

    @Test
    void testCalculatePnLWithActiveHolding() {
        String userId = "usr-1";
        Stock stock = new Stock("stk-1", "RELIANCE", "Reliance Industries");

        Holding holding = new Holding("hld-1", userId, "stk-1", new BigDecimal("10"), new BigDecimal("2500.00"));
        holding.setStock(stock);

        MarketPrice mp = new MarketPrice();
        mp.setStockId("stk-1");
        mp.setLtp(new BigDecimal("2800.00"));
        mp.setPriceChange(new BigDecimal("50.00"));

        when(holdingRepository.findActiveHoldingsByUserId(userId)).thenReturn(List.of(holding));
        when(orderRepository.findByUserIdWithDetails(userId)).thenReturn(Collections.emptyList());
        when(marketPriceRepository.findLatestByStockId("stk-1")).thenReturn(Optional.of(mp));

        PnLReportDto pnl = pnLCalculator.calculatePnL(userId);

        assertNotNull(pnl);
        assertEquals(new BigDecimal("25000.0000"), pnl.getTotalInvested());
        assertEquals(new BigDecimal("28000.0000"), pnl.getTotalPortfolioValue());
        assertEquals(new BigDecimal("3000.0000"), pnl.getUnrealizedPnl());
        assertEquals(new BigDecimal("12.00"), pnl.getProfitPercentage());
        assertEquals(new BigDecimal("500.0000"), pnl.getDayPnl());
        assertEquals(1, pnl.getPositionPnL().size());
        assertEquals("RELIANCE", pnl.getPositionPnL().get(0).getSymbol());
    }

    @Test
    void testCalculatePnLWithEmptyHoldings() {
        String userId = "usr-empty";
        when(holdingRepository.findActiveHoldingsByUserId(userId)).thenReturn(Collections.emptyList());
        when(orderRepository.findByUserIdWithDetails(userId)).thenReturn(Collections.emptyList());

        PnLReportDto pnl = pnLCalculator.calculatePnL(userId);

        assertNotNull(pnl);
        assertEquals(0, pnl.getTotalInvested().compareTo(BigDecimal.ZERO));
        assertEquals(0, pnl.getTotalPortfolioValue().compareTo(BigDecimal.ZERO));
        assertEquals(0, pnl.getTotalPnl().compareTo(BigDecimal.ZERO));
        assertTrue(pnl.getPositionPnL().isEmpty());
    }

    @Test
    @DisplayName("MARKET SELL order with null limit price computes realized P&L against BUY cost basis minus charges")
    void testMarketSellUsesBuyCostBasisWhenPriceIsNull() {
        String userId = "usr-mkt";
        Stock stock = new Stock("stk-1", "RELIANCE", "Reliance Industries");

        Order buyOrder = new Order();
        buyOrder.setId("ord-buy");
        buyOrder.setStockId("stk-1");
        buyOrder.setStock(stock);
        buyOrder.setOrderType("MARKET");
        buyOrder.setSide("BUY");
        buyOrder.setStatus("FILLED");
        buyOrder.setQuantity(new BigDecimal("10"));
        buyOrder.setFilledQuantity(new BigDecimal("10"));
        buyOrder.setPrice(null);
        buyOrder.setAverageExecutionPrice(new BigDecimal("2500.00"));

        OrderExecution sellExec = new OrderExecution();
        sellExec.setTradeCharges(new BigDecimal("20.00"));

        Order sellOrder = new Order();
        sellOrder.setId("ord-sell");
        sellOrder.setStockId("stk-1");
        sellOrder.setStock(stock);
        sellOrder.setOrderType("MARKET");
        sellOrder.setSide("SELL");
        sellOrder.setStatus("FILLED");
        sellOrder.setQuantity(new BigDecimal("10"));
        sellOrder.setFilledQuantity(new BigDecimal("10"));
        sellOrder.setPrice(null);
        sellOrder.setAverageExecutionPrice(new BigDecimal("3000.00"));
        sellOrder.setExecutions(List.of(sellExec));

        when(holdingRepository.findActiveHoldingsByUserId(userId)).thenReturn(Collections.emptyList());
        when(orderRepository.findByUserIdWithDetails(userId)).thenReturn(List.of(buyOrder, sellOrder));

        PnLReportDto pnl = pnLCalculator.calculatePnL(userId);

        // Gross profit: (3000 - 2500) * 10 = 5000.0000; minus 20.00 charges = 4980.0000
        assertEquals(new BigDecimal("4980.0000"), pnl.getRealizedPnl());
        assertEquals(new BigDecimal("4980.0000"), pnl.getTotalPnl());
    }
}
