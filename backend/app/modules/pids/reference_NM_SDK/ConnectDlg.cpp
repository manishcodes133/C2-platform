// ConnectDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "ConnectDlg.h"


// CConnectDlg dialog

IMPLEMENT_DYNAMIC(CConnectDlg, CDialog)
CConnectDlg::CConnectDlg(CWnd* pParent /*=NULL*/)
	: CDialog(CConnectDlg::IDD, pParent)
	, m_addrNM(0x7F000001)
	, m_nNMUnit(1)
{
	//m_bTLS = false;
	m_nTlsType = 0;
	
}

CConnectDlg::~CConnectDlg()
{
}

void CConnectDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_IPAddress(pDX, IDC_NM_IP, m_addrNM);
	DDX_Text(pDX, IDC_NM_UNIT, m_nNMUnit);
	DDV_MinMaxInt(pDX, m_nNMUnit, 1, 10);
	//DDX_Check(pDX, IDC_TLS_CHECK, m_bTLS);
	DDX_Control(pDX, IDC_TLS_COMBO, m_CbxTLSCombo);
}


BEGIN_MESSAGE_MAP(CConnectDlg, CDialog)
	ON_CBN_SELCHANGE(IDC_TLS_COMBO, &CConnectDlg::OnCbnSelchangeTlsCombo)
END_MESSAGE_MAP()


// CConnectDlg message handlers

BOOL CConnectDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	CSpinButtonCtrl* pSpin = (CSpinButtonCtrl*)GetDlgItem( IDC_NM_UNIT_SPN );
	pSpin->SetRange( 1, 10 );
	
	m_CbxTLSCombo.AddString(_T("None"));
	m_CbxTLSCombo.AddString(_T("1.2"));
	m_CbxTLSCombo.AddString(_T("1.3"));
	m_CbxTLSCombo.SetCurSel(m_nTlsType);
	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}


void CConnectDlg::OnCbnSelchangeTlsCombo()
{
	m_nTlsType = m_CbxTLSCombo.GetCurSel();
}
