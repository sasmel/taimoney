// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Wallet } from "lucide-react";
import { CurrencyInput } from "../src/client/components/ui/CurrencyInput";
import { EmptyState } from "../src/client/components/ui/EmptyState";
import { ToastProvider } from "../src/client/components/ui/Toast";
import { LoginPage } from "../src/client/pages/auth/LoginPage";

describe("Componentes de Interface — Taimoney", () => {
  it("CurrencyInput formata centavos em R$ corretamente ao digitar", () => {
    const onChange = vi.fn();
    render(
      <CurrencyInput
        label="Valor da compra"
        valueCents={123456}
        onChangeCents={onChange}
      />,
    );

    const input = screen.getByLabelText("Valor da compra") as HTMLInputElement;
    expect(input.value).toBe("R$ 1.234,56");

    fireEvent.change(input, { target: { value: "R$ 50,00" } });
    expect(onChange).toHaveBeenCalledWith(5000);
  });

  it("EmptyState renderiza título, descrição e ação", () => {
    render(
      <EmptyState
        icon={Wallet}
        title="Sem despesas"
        description="Adicione sua primeira despesa."
        action={<button type="button">Adicionar</button>}
      />,
    );

    expect(screen.getByText("Sem despesas")).toBeInTheDocument();
    expect(screen.getByText("Adicione sua primeira despesa.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeInTheDocument();
  });

  it("LoginPage exibe campos de e-mail, senha e aviso de acesso por convite", () => {
    render(
      <MemoryRouter>
        <ToastProvider>
          <LoginPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Entrar na conta")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("Senha")).toBeInTheDocument();
    expect(screen.getByText("Esqueci minha senha")).toBeInTheDocument();
    expect(screen.getByText("O acesso ao Taimoney é exclusivo por convite.")).toBeInTheDocument();
  });
});
